import 'server-only';
import { db, LeadRow, phoneRecent } from './db';
import { notifyLead, siteUrl } from './notify';
import { onLeadComplete } from './automations';
import { cleanLeadInput } from './sanitize';
import { areasOfCity } from './areas';
import { CITIES, PARKING_OPTIONS, ROOMS_VALUES, normalizePhone, type Address, type When } from './validate';
import { fetchTwilioMedia, forwardToOperator, windowLeftMs, type InboxState, type Media } from './inbox';
import { sendWhatsAppText } from './whatsapp';
import { messagesPaused } from './pause';
import { waFunnelLive } from './qa';
import { readAnswer, type AddrPatch, type Reading } from './waAi';
import { gaEvent } from './gaServer';
import { markQualified } from './qualify';
import { toHeCity } from './cities';

/**
 * Funnel F: the whole funnel as a WhatsApp chat.
 *
 * The Google Ads message asset opens WhatsApp with a starter message already typed (e.g. "היי, אני רוצה הצעת מחיר להובלה #G1").
 * The customer taps send; that message opens WhatsApp's 24h window, so everything the bot sends is a free-form reply (no templates).
 * The bot then asks the funnel questions one at a time: from → to → when → video → name. Claude (lib/waAi.ts) reads the
 * free-text answers; only what is still missing is asked again. When the chat is done the lead is completed exactly like
 * funnels B–E (tender opened, movers in the area alerted, operator alert), and the tender link is sent in the chat.
 *
 * Rules kept here (see CLAUDE.md → WhatsApp rules):
 *  - The bot only answers messages: one reply per customer message. Reminders: at most 2 per chat, at 20:30 and then 10:00
 *    (Israel time), and only inside the 24h window after the customer's last message.
 *  - "הסר"/STOP ends the chat (app/api/twilio/inbound). Asking for a person hands the chat to the operator's inbox.
 *  - A starter that begins with "QA" (or any chat from the operator's own number) is a test: the lead is a QA test lead,
 *    so no mover is messaged (lib/qa.ts).
 */

type Side = 'from' | 'to';
type AddrField = 'city' | 'address' | 'rooms' | 'floor' | 'elevator' | 'elevator_type' | 'crane' | 'parking';
export type Step = 'from' | 'to' | 'when' | 'video' | 'name' | 'done';
type Data = {
  from?: Partial<Address>; to?: Partial<Address>; when?: Partial<When>;
  ask?: string;            // the question the bot is waiting for: 'from' (opener), 'from.floor', 'when', 'video', 'name', …
  name?: string; profile?: string;
  video_refusals?: number; videos?: number;
  /** 'en': the chat started with an English starter (the English site): the bot asks and answers in English. */
  lang?: 'en';
};
export type FunnelState = {
  phone: string; lead_id: string | null; lead_token: string | null; step: Step; data: Data; source: string | null;
  test: boolean; status: 'active' | 'done' | 'handoff' | 'stopped'; last_in: string; reminders: number;
};

const secret = () => process.env.MM_ADMIN_SECRET;
/** furthest_step on the lead (1 = chat opened). GA4 funnel_step names: 1_start 2_to 3_when 4_video 5_name 6_done (each when that question is reached). */
const STEP_NO: Record<Step, number> = { from: 1, to: 2, when: 3, video: 4, name: 5, done: 6 };
const GA_NAME: Record<Step, string> = { from: 'start', to: 'to', when: 'when', video: 'video', name: 'name', done: 'done' };

// ── Starter message ────────────────────────────────────────────────────────────────────────────────────────────────
/** The ad's starter message: mentions a move and a price/offer, or carries an ad-group code like "#G1". */
const CODE = /#([A-Za-z]{1,3}\d{0,3})\b/;
/** An English starter (the English site's WhatsApp buttons, or anyone asking for a moving quote in English). */
export const isEnStarter = (body: string) => !/[\u0590-\u05FF]/.test(body) && /\b(mov(e|ing|ers?)|relocat\w*)\b/i.test(body) && /\b(quotes?|prices?|offers?|estimates?)\b/i.test(body) && body.length <= 160;
export const isStarter = (body: string) => CODE.test(body) || (/הובל/.test(body) && /(הצע|מחיר)/.test(body) && body.length <= 120) || isEnStarter(body);
const isQaStarter = (body: string) => /^\s*QA\b/i.test(body);

/**
 * Which ad the chat came from, saved on the lead as utm_campaign. Funnel F has one WhatsApp ad, labelled F2:
 *   "היי, אני רוצה הצעת מחיר להובלה."  → F2
 * The earlier variants ("…להובלה!", "…להובלה בבקשה", once F1 / F3) are also counted as F2, in case an old ad is still live.
 * The /f landing page's starter ("היי, הגעתי דרך MoveMatch …") → FL (site, not an ad).
 * The floating WhatsApp button on the landing pages ("היי, הגעתי מהאתר של MoveMatch …") → FW (site, not an ad).
 * A "#code" in the starter (e.g. #G1) also works. Anything else: null (unknown).
 */
export function starterSource(body: string): string | null {
  const code = body.match(CODE)?.[1];
  if (code) return code.toUpperCase();
  const t = body.replace(/^\s*QA\b/i, '').trim();
  // The /f landing page's green button (components/themed/WhatsAppCta.tsx): "היי, הגעתי דרך MoveMatch ואני רוצה…" → FL,
  // so chats from the site are not counted as the Google Ads WhatsApp ad (F2).
  if (/הגעתי דרך MoveMatch/i.test(t)) return 'FL';
  // The floating WhatsApp button on every landing page (components/themed/WhatsAppFloat.tsx) → FW.
  if (/הגעתי מהאתר של MoveMatch/i.test(t)) return 'FW';
  // The English site's starters (components/themed/WhatsAppCta.tsx, WhatsAppFloat.tsx): same labels. Other English text: unknown.
  if (/found you through MoveMatch/i.test(t)) return 'FL';
  if (/from the MoveMatch website/i.test(t)) return 'FW';
  if (isEnStarter(t)) return null;
  if (/(בבקשה[.!]?|[.!])$/.test(t)) return 'F2';
  return null;
}

/** Is this message for the bot? Returns the chat state to continue (or a fresh one to start), null for the normal inbox. */
export async function funnelFor(digits: string, body: string): Promise<FunnelState | null> {
  const { data, error } = await db().rpc('mm_wa_funnel_get', { p_secret: secret(), p_phone: digits });
  if (error) { console.error('[wa-funnel] get (migration 026 applied?)', error.message); return null; }
  const st = data as FunnelState | null;
  if (st?.status === 'active') return st;
  if (isStarter(body)) return { phone: digits, lead_id: null, lead_token: null, step: 'from', data: {}, source: null, test: false, status: 'active', last_in: new Date().toISOString(), reminders: 0, isNew: true } as FunnelState & { isNew: true };
  // A video sent after the chat finished: add it to the lead.
  if (st?.status === 'done' && st.lead_id) return { ...st, afterDone: true } as FunnelState & { afterDone: true };
  return null;
}

/** "הסר" / STOP: the bot stops (no more questions or reminders). */
export async function stopFunnel(digits: string) {
  const { data } = await db().rpc('mm_wa_funnel_get', { p_secret: secret(), p_phone: digits });
  if ((data as FunnelState | null)?.status === 'active') await save(digits, { status: 'stopped', next_reminder_at: null });
}

// ── Questions ──────────────────────────────────────────────────────────────────────────────────────────────────────
const PARKING_Q = ['כמה רחוק המשאית יכולה לחנות מהכניסה לבניין? (כתבו מספר)', ...PARKING_OPTIONS.map((o, i) => `${i + 1}. ${o.label}`)].join('\n');
const FIELD_Q: Record<AddrField, (s: Side) => string> = {
  city: (s) => (s === 'from' ? 'מאיזו עיר עוברים?' : 'לאיזו עיר עוברים?'),
  address: () => 'מה הרחוב ומספר הבית?',
  rooms: () => 'כמה חדרים יש בדירה שממנה עוברים? (כולל סלון. כתבו מספר, למשל 3 או 3.5, או "בית פרטי")',
  floor: () => 'באיזו קומה הדירה? (קרקע = 0)',
  elevator: () => 'יש מעלית בבניין? (כן / לא) אם כן, היא קטנה, בינונית או גדולה?',
  elevator_type: () => 'מה גודל המעלית: קטנה, בינונית או גדולה?',
  crane: () => 'אפשר להשתמש במנוף בכתובת הזו? (כן / לא / לא יודעים)',
  parking: () => PARKING_Q,
};
const OPENER: Record<Side, string> = {
  // Questions that ask for several things: one item per line, each with its own emoji (easier to read on a phone).
  from: '*מאיפה עוברים?*\nכתבו בהודעה אחת:\n🏙️ עיר\n📍 רחוב ומספר\n🏠 כמה חדרים (כולל סלון)\n🛗 האם יש מעלית',
  to: '*ולאן עוברים?*\nכתבו בהודעה אחת:\n🏙️ עיר\n📍 רחוב ומספר\n🛗 האם יש מעלית',
};
const WHEN_Q = '*מתי ההובלה?*\n📅 תאריך (למשל 15/12), "סוף החודש" או "גמיש"\n🕗 ואם יש העדפה: בוקר / צהריים / אחה״צ';
const VIDEO_Q = '*כמעט סיימנו 🎥*\nצלמו סרטון קצר ושלחו אותו כאן:\n🚪 עוברים על כל החדרים\n🗄️ עם ארונות פתוחים\n⏱️ עד 3 דקות\n\nכך המובילים נותנים מחיר מדויק בלי לבוא לראות את הדירה.';
const NAME_Q = 'ועל איזה שם לרשום את הבקשה?';
const TIME_Q = 'באיזה חלק של היום מתאים להתחיל?\n🌅 בוקר (7–11)\n☀️ צהריים (11–15)\n🌇 אחר הצהריים (15–19)\n🤷 לא משנה';
// English versions of the questions (chats that started in English). Tap buttons are Hebrew-only, so English chats get text.
const PARKING_Q_EN = ['How far from the building entrance can the truck park? (reply with a number)', '1. Up to 10 m', '2. 10 to 30 m', '3. 30 to 60 m', '4. 60 to 100 m', '5. Over 100 m / no parking'].join('\n');
const FIELD_Q_EN: Record<AddrField, (s: Side) => string> = {
  city: (s) => (s === 'from' ? 'Which city are you moving from?' : 'Which city are you moving to?'),
  address: () => 'What is the street and house number?',
  rooms: () => 'How many rooms does the home you are leaving have? (In Israel the living room counts: 2 bedrooms + living room = 3. Reply with a number, e.g. 3 or 3.5, or "house")',
  floor: () => 'Which floor is the apartment on? (ground floor = 0)',
  elevator: () => 'Is there an elevator in the building? (yes / no) If yes, is it small, medium or large?',
  elevator_type: () => 'What size is the elevator: small, medium or large?',
  crane: () => 'Can a crane be used at this address? (yes / no / not sure)',
  parking: () => PARKING_Q_EN,
};
const OPENER_EN: Record<Side, string> = {
  from: '*Where are you moving from?*\nPlease write in one message:\n🏙️ City\n📍 Street and house number\n🏠 How many rooms (in Israel the living room counts as a room)\n🛗 Is there an elevator',
  to: '*And where are you moving to?*\nPlease write in one message:\n🏙️ City\n📍 Street and house number\n🛗 Is there an elevator',
};
const WHEN_Q_EN = '*When is the move?*\n📅 Date (e.g. 15/12), "end of the month" or "flexible"\n🕗 And if you have a preference: morning / midday / afternoon';
const VIDEO_Q_EN = '*Almost done 🎥*\nFilm a short video and send it here:\n🚪 Walk through every room\n🗄️ With wardrobes open\n⏱️ Up to 3 minutes\n\nThis way movers can give an exact price without coming to see the home.';
const NAME_Q_EN = 'And what name should we put the request under?';
const TIME_Q_EN = 'What time of day suits you to start?\n🌅 Morning (7–11)\n☀️ Midday (11–15)\n🌇 Afternoon (15–19)\n🤷 Any time';

/** Every other bot message, in Hebrew and English. */
const TX = {
  he: {
    welcome: (hi: string) => [`היי${hi ? ` ${hi}` : ''}! 👋 כאן MoveMatch.`, '⏱️ כמה שאלות פשוטות, בערך 4 דקות', '💬 הצעות מחיר ממובילים מאומתים באזור שלכם, ישירות לכאן', '✅ בחינם וללא התחייבות', '', 'בהמשך השיחה אתם מאשרים ש-MoveMatch תעביר את הפרטים שתמסרו כאן למובילים ותשלח לכם עדכונים בוואטסאפ. להפסקה בכל שלב: כתבו "הסר".'].join('\n'),
    resume: 'ממשיכים מאיפה שעצרנו 🙂\n\n',
    recent: 'כבר נפתח מכרז הובלה עם המספר הזה בחודש האחרון, ולכן לא נוכל לפתוח חדש כרגע. יש שאלה? כתבו כאן ונחזור אליכם 🙏',
    invalid: 'כדי לפתוח בקשה צריך מספר נייד ישראלי. אפשר למלא את הפרטים באתר: https://movematch.co.il',
    videoFail: 'לא הצלחנו לשמור את הסרטון 😕 אפשר לנסות שוב, או לצלם סרטון קצר יותר.\n\n',
    videoGot: 'קיבלנו את הסרטון 👍\n\n',
    voice: 'כרגע אפשר לענות רק בהקלדה או בכפתורים 🙂\n\n',
    videoNext: 'קיבלנו את הסרטון 👍 אם יש עוד חדרים, אפשר לשלוח עוד סרטונים גם בהמשך.\n\n',
    noVideoOk: 'אין בעיה, נמשיך בלי סרטון. מוביל ייצור איתכם קשר כדי להבין מה עובר.\n\n',
    videoWhy: 'הסרטון חוסך לכם ביקור של מוביל בבית ונותן מחיר מדויק יותר. אפשר לצלם גם מאוחר יותר ולשלוח כאן.\nאם בכל זאת אין אפשרות, כתבו "בלי סרטון" ונמשיך.',
    done: (first: string, no: number | null, test: boolean, held: boolean, link: string) => [`תודה ${first}! 🎉 מכרז הובלה מס׳ ${no} נפתח.`,
      test ? '🧪 זו בדיקה (QA): הבקשה נשמרה כליד בדיקה ולא נשלחה לאף מוביל.'
        : held ? 'אנחנו מעבירים את הפרטים למובילים באזור שלך. כל הצעת מחיר תגיע לכאן, ואפשר לראות את כולן ולהשוות בדף המכרז:'
        : 'המובילים באזור שלך מקבלים עכשיו את הפרטים. כל הצעת מחיר תגיע לכאן, ואפשר לראות את כולן ולהשוות בדף המכרז:',
      link, '', 'צוות MoveMatch'].join('\n'),
    human: 'בטח! נציג של MoveMatch יחזור אליכם כאן בהקדם 🙏',
    waitingVideo: 'מחכים לסרטון 🙂\n\n',
    notUnderstood: 'לא הבנתי עד הסוף 🙂 ',
    lateVideoOk: 'קיבלנו את הסרטון והוספנו אותו לבקשה שלך 👍',
    lateVideoFail: 'לא הצלחנו לשמור את הסרטון 😕 אפשר לנסות שוב, או לשלוח קובץ קצר יותר.',
    remind1: (hi: string) => `היי${hi ? ` ${hi}` : ''} 👋 נשארו רק עוד כמה שאלות כדי לקבל הצעות מחיר להובלה.\n\n`,
    remind2: 'תזכורת אחרונה מ-MoveMatch 🚚 אם עדיין מחפשים מוביל, אפשר להמשיך מכאן:\n\n',
    noVideoWords: /^(בלי סרטון|אין לי סרטון|אין סרטון|לא רוצה|לא יכול(ה)?|אין)$/,
    skipVideo: /בלי סרטון/,
    declineVideo: /אין|לא יכול|לא רוצה|בלי סרטון|אחר כך|מאוחר/,
    profileFallback: 'לקוח וואטסאפ',
  },
  en: {
    welcome: (hi: string) => [`Hi${hi ? ` ${hi}` : ''}! 👋 This is MoveMatch.`, '⏱️ A few simple questions, about 4 minutes', '💬 Price quotes from vetted movers in your area, straight to this chat', '✅ Free, with no obligation', '', 'By continuing, you agree that MoveMatch passes the details you give here to movers and sends you updates on WhatsApp. To stop at any time, write "STOP".'].join('\n'),
    resume: "Let's continue where we left off 🙂\n\n",
    recent: "A moving tender was already opened with this number in the last month, so we can't open a new one right now. Any questions? Write here and we'll get back to you 🙏",
    invalid: 'To open a request we need an Israeli mobile number. You can fill in your details on the website: https://movematch.co.il/en',
    videoFail: "We couldn't save the video 😕 Please try again, or film a shorter video.\n\n",
    videoGot: 'Got your video 👍\n\n',
    voice: 'For now, please reply by typing 🙂\n\n',
    videoNext: 'Got your video 👍 If there are more rooms, you can send more videos later too.\n\n',
    noVideoOk: "No problem, we'll continue without a video. A mover will contact you to understand what is moving.\n\n",
    videoWhy: 'The video saves you a home visit from a mover and gives a more exact price. You can also film later and send it here.\nIf it really is not possible, write "no video" and we will continue.',
    done: (first: string, no: number | null, test: boolean, held: boolean, link: string) => [`Thank you ${first}! 🎉 Moving tender no. ${no} is open.`,
      test ? '🧪 This is a test (QA): the request was saved as a test lead and not sent to any mover.'
        : held ? 'We are passing your details to movers in your area. Every price quote will arrive here, and you can see and compare them all on your tender page:'
        : 'Movers in your area are receiving your details now. Every price quote will arrive here, and you can see and compare them all on your tender page:',
      link, '', 'The MoveMatch team'].join('\n'),
    human: 'Of course! Someone from the MoveMatch team will get back to you here soon 🙏',
    waitingVideo: 'Waiting for your video 🙂\n\n',
    notUnderstood: "Sorry, I didn't quite get that 🙂 ",
    lateVideoOk: 'Got your video and added it to your request 👍',
    lateVideoFail: "We couldn't save the video 😕 Please try again, or send a shorter file.",
    remind1: (hi: string) => `Hi${hi ? ` ${hi}` : ''} 👋 Just a few more questions and you can get moving quotes.\n\n`,
    remind2: 'A last reminder from MoveMatch 🚚 If you are still looking for a mover, you can continue here:\n\n',
    noVideoWords: /^(no video|no|i don'?t have (a|one|a video)|i can'?t|can'?t|cannot|not now|later)$/i,
    skipVideo: /no video|without (a )?video/i,
    declineVideo: /no video|without|can'?t|cannot|don'?t have|later|not now|skip/i,
    profileFallback: 'WhatsApp customer',
  },
};
type Lang = 'he' | 'en';
const langOf = (d: Data | undefined): Lang => (d?.lang === 'en' ? 'en' : 'he');

const LABEL: Record<AddrField, string> = { city: 'city', address: 'street and house number', rooms: 'number of rooms in the home they are leaving', floor: 'floor', elevator: 'elevator (and its size)', elevator_type: 'elevator size', crane: 'crane', parking: 'truck parking distance' };

function missing(a: Partial<Address> | undefined, side: Side): AddrField | null {
  if (!a?.city) return 'city';
  if (!a.address) return 'address';
  if (side === 'from' && !a.rooms) return 'rooms'; // home size: origin only
  // Elevator first: with an elevator we ask its size and skip the floor; stairs only → the floor matters.
  if (a.elevator == null) return 'elevator';
  if (a.elevator && !a.elevator_type) return 'elevator_type';
  if (a.elevator === false && !a.floor) return 'floor';
  // No crane question since 22 Nov 2026 (shorter funnel). Its parsers stay, so a chat waiting on that answer still works.
  if (!a.parking) return 'parking';
  return null;
}

// Closed questions are sent with tap buttons / a pick-list (Twilio Content, session-only: no Meta approval needed).
// Created in Twilio on 18 Nov 2026 (friendly names mm_chat_*); the button ids come back as ButtonPayload / ListId.
// mm_chat_rooms (list-picker, 7 rows). Created in Twilio on 20 Nov 2026.
const ROOMS_SID = 'HXf8517eb74a71038103bdfaef04b17a9b';
const BUTTONS: Partial<Record<AddrField | 'time', { sid: string; text: string }>> = {
  elevator: { sid: 'HXfddbc2c06c6da654f9b404874f5f7b86', text: 'יש מעלית בבניין?' },             // elev_yes / elev_no
  elevator_type: { sid: 'HXa5251204d878ae4fdbcdc72b7944d91a', text: 'מה גודל המעלית?' },           // size_small / size_regular / size_large
  crane: { sid: 'HX78c49363103cab8d4ac28c24e17d40d3', text: 'אפשר להשתמש במנוף בכתובת הזו?' },   // crane_yes / crane_no / crane_unknown
  rooms: { sid: ROOMS_SID, text: 'כמה חדרים יש בדירה שממנה עוברים (כולל סלון)? לחצו על "בחירת גודל".' }, // rooms_r1 … rooms_r6 / rooms_house
  parking: { sid: 'HXf73d12558cf6fb8f54fbf9550a2b723c', text: 'כמה רחוק המשאית יכולה לחנות מהכניסה לבניין? לחצו על "בחירת מרחק".' }, // park_p10 … park_far
  time: { sid: 'HX4e8edb220bf99e3a8308861c8f943be1', text: 'באיזה חלק של היום מתאים להתחיל? לחצו על "בחירת שעה".' }, // time_morning / time_noon / time_afternoon / time_any
};
const buttonsFor = (ask: string | undefined) => BUTTONS[(ask || '').split('.')[1] as AddrField | 'time'];

/** Send the question the bot is waiting for, after an optional prefix (buttons when the question has them). */
async function sayQuestion(digits: string, prefix: string, ask: string | undefined, lang: Lang = 'he') {
  const b = lang === 'en' ? undefined : buttonsFor(ask); // the tap buttons (Twilio Content) are in Hebrew
  const plain = `${prefix}${questionText(ask, lang)}`.trim(); // also the fallback if Twilio refuses the buttons
  return b ? say(digits, `${prefix}${b.text}`.trim(), { sid: b.sid, fallback: plain }) : say(digits, plain);
}

/** Taps on the buttons / pick-list: the answer, without asking Claude. */
function buttonAnswer(payload: string): Partial<Address> | null {
  const [k, v] = payload.split('_');
  if (k === 'elev') return v === 'yes' ? { elevator: true } : v === 'no' ? { elevator: false, elevator_type: '' } : null;
  if (k === 'size' && ['small', 'regular', 'large'].includes(v)) return { elevator: true, elevator_type: v as Address['elevator_type'] };
  if (k === 'crane' && ['yes', 'no', 'unknown'].includes(v)) return { crane: v as Address['crane'] };
  if (k === 'park' && PARKING_OPTIONS.some((o) => o.v === v)) return { parking: v as Address['parking'] };
  if (k === 'rooms' && ROOMS_VALUES.includes(v)) return { rooms: v as Address['rooms'] };
  return null;
}
const timeAnswer = (payload: string): Partial<When> | null =>
  payload === 'time_any' ? { time: '', time_flexible: true }
  : ['time_morning', 'time_noon', 'time_afternoon'].includes(payload) ? { time: payload.slice(5) as When['time'], time_flexible: false } : null;

// ── Simple answers are read by plain code (no AI cost); only free text that doesn't fit goes to Claude ─────────────
const tidy = (t: string) => t.trim().replace(/[.!,\s]+$/u, '').replace(/\s+/g, ' ');
function quickAddress(field: AddrField, raw: string): Partial<Address> | null {
  const t = tidy(raw);
  const en = quickAddressEn(field, t);
  if (en) return en;
  if (field === 'floor') { const m = t.match(/^(?:קומה\s*)?(-?\d{1,2})$/); return m ? { floor: m[1] } : /^(קומת )?קרקע$/.test(t) ? { floor: '0' } : null; }
  if (field === 'city') return (CITIES as string[]).includes(t) ? { city: t } : null; // abbreviations (ת"א) go to Claude, which writes the full name
  if (field === 'address') return /^[א-ת"'׳״ .-]{2,30} \d{1,4}[א-ת]?$/.test(t) ? { address: t } : null;
  if (field === 'elevator' || field === 'elevator_type') {
    const sz = /^(מעלית )?(קטנה)$/.test(t) ? 'small' : /^(מעלית )?(בינונית|רגילה)$/.test(t) ? 'regular' : /^(מעלית )?(גדולה)$/.test(t) ? 'large' : null;
    if (sz) return { elevator: true, elevator_type: sz };
    if (field === 'elevator' && /^(כן|יש|יש מעלית)$/.test(t)) return { elevator: true };
    if (field === 'elevator' && /^(לא|אין|אין מעלית|רק מדרגות|מדרגות)$/.test(t)) return { elevator: false, elevator_type: '' };
    return null;
  }
  if (field === 'rooms') return roomsOf(t);
  if (field === 'crane') return /^(כן|אפשר)$/.test(t) ? { crane: 'yes' } : /^(לא|אי אפשר)$/.test(t) ? { crane: 'no' } : /^לא יודע(ת|ים)?$/.test(t) ? { crane: 'unknown' } : null;
  if (field === 'parking') { const m = t.match(/^[1-5]$/); return m ? { parking: PARKING_OPTIONS[Number(m[0]) - 1].v } : null; }
  return null;
}
/** English answers (English chats, or anyone who answers in English). */
function quickAddressEn(field: AddrField, t: string): Partial<Address> | null {
  if (/[\u0590-\u05FF]/.test(t)) return null;
  const l = t.toLowerCase();
  if (field === 'floor') { const m = l.match(/^(?:floor\s*)?(-?\d{1,2})(?:st|nd|rd|th)?(?:\s*floor)?$/); return m ? { floor: m[1] } : /^(ground|ground floor|g)$/.test(l) ? { floor: '0' } : null; }
  if (field === 'city') { const c = toHeCity(t); return (CITIES as string[]).includes(c) ? { city: c } : null; }
  if (field === 'address') return /^[a-z'" .-]{2,30} \d{1,4}[a-z]?$/i.test(t) || /^\d{1,4}[a-z]? [a-z'" .-]{2,30}$/i.test(t) ? { address: t } : null;
  if (field === 'elevator' || field === 'elevator_type') {
    const sz = /^(a )?(small)( one| elevator)?$/.test(l) ? 'small' : /^(a )?(medium|regular|normal|average)( one| elevator)?$/.test(l) ? 'regular' : /^(a )?(large|big)( one| elevator)?$/.test(l) ? 'large' : null;
    if (sz) return { elevator: true, elevator_type: sz };
    if (field === 'elevator' && /^(yes|yeah|yep|there is|there is one|yes there is)$/.test(l)) return { elevator: true };
    if (field === 'elevator' && /^(no|nope|no elevator|stairs|stairs only|only stairs|there isn'?t)$/.test(l)) return { elevator: false, elevator_type: '' };
    return null;
  }
  if (field === 'rooms') {
    if (/^(a )?(private )?(house|home|cottage|villa)$/.test(l)) return { rooms: 'house' };
    if (/^studio$/.test(l)) return { rooms: 'r1' };
    const m = l.match(/^(\d{1,2})(?:[.,]5| and a half)?(?: rooms?)?$/);
    if (!m || Number(m[1]) < 1) return null;
    const n = Number(m[1]);
    return { rooms: (n >= 6 ? 'r6' : `r${n}`) as Address['rooms'] };
  }
  if (field === 'crane') return /^(yes|yeah|possible)$/.test(l) ? { crane: 'yes' } : /^(no|not possible)$/.test(l) ? { crane: 'no' } : /^(not sure|don'?t know|no idea)$/.test(l) ? { crane: 'unknown' } : null;
  return null;
}

function quickWhen(raw: string): Partial<When> | null {
  const t = tidy(raw);
  if (/^(flexible|i'?m flexible|not sure( yet)?|don'?t know( yet)?)$/i.test(t)) return { date: '', date_flexible: true, time: '', time_flexible: true };
  if (/^(גמיש|גמישים|לא יודע(ת|ים)?( עדיין)?|עוד לא יודע(ת|ים)?)$/.test(t)) return { date: '', date_flexible: true, time: '', time_flexible: true };
  return /^\d{1,2}[./]\d{1,2}([./]\d{2,4})?( (ב)?(בוקר|צהריים|אחה"?צ|אחר הצהריים))?$/.test(t) ? fallbackWhen(t) : null;
}
function quickTime(raw: string): Partial<When> | null {
  const t = tidy(raw);
  const l = t.toLowerCase();
  if (/^(in the )?morning$/.test(l)) return { time: 'morning', time_flexible: false };
  if (/^(at )?(midday|noon|lunchtime)$/.test(l)) return { time: 'noon', time_flexible: false };
  if (/^(in the )?(afternoon|evening)$/.test(l)) return { time: 'afternoon', time_flexible: false };
  if (/^(any ?time|doesn'?t matter|no preference|flexible|whenever)$/.test(l)) return { time: '', time_flexible: true };
  if (/^(ב)?בוקר$/.test(t)) return { time: 'morning', time_flexible: false };
  if (/^(ב)?צהריים$/.test(t)) return { time: 'noon', time_flexible: false };
  if (/^(אחה"?צ|אחר הצהריים|ערב)$/.test(t)) return { time: 'afternoon', time_flexible: false };
  if (/^(לא משנה|גמיש|כל שעה|לא חשוב)$/.test(t)) return { time: '', time_flexible: true };
  return null;
}
/** "3", "3.5", "3 וחצי", "4 חדרים", "דירת 2 חדרים", "בית פרטי" → rooms; anything else (e.g. "2 חדרי שינה") goes to Claude. */
function roomsOf(t: string): Partial<Address> | null {
  if (/^(ב?בית( פרטי)?|קוטג'?׳?|וילה|דו[- ]?משפחתי)$/.test(t)) return { rooms: 'house' };
  if (/^סטודיו$/.test(t)) return { rooms: 'r1' };
  const m = t.match(/^(?:דירת |דירה של )?(\d{1,2})(?:[.,]5| וחצי)?(?: חדרים| חד'?׳?)?$/);
  if (!m) return null;
  const n = Number(m[1]);
  return n < 1 ? null : { rooms: (n >= 6 ? 'r6' : `r${n}`) as Address['rooms'] };
}
const quickName = (raw: string) => { const t = tidy(raw); return /^[\p{L}'"׳״ -]{2,40}$/u.test(t) && t.split(' ').length <= 4 ? t : null; };

/** The text of the question the bot is waiting for (also used by reminders). */
export function questionText(ask: string | undefined, lang: Lang = 'he'): string {
  const en = lang === 'en';
  const O = en ? OPENER_EN : OPENER, F = en ? FIELD_Q_EN : FIELD_Q;
  if (!ask || ask === 'from' || ask === 'to') return O[(ask as Side) || 'from'];
  if (ask === 'when.time') return en ? TIME_Q_EN : TIME_Q;
  const [side, field] = ask.split('.') as [Side, AddrField];
  if (field && F[field]) return F[field](side);
  return ask === 'when' ? (en ? WHEN_Q_EN : WHEN_Q) : ask === 'video' ? (en ? VIDEO_Q_EN : VIDEO_Q) : ask === 'name' ? (en ? NAME_Q_EN : NAME_Q) : O.from;
}

// ── State ──────────────────────────────────────────────────────────────────────────────────────────────────────────
async function save(digits: string, p: Record<string, unknown>) {
  const { data, error } = await db().rpc('mm_wa_funnel_save', { p_secret: secret(), p_phone: digits, p });
  if (error) console.error('[wa-funnel] save', error.message);
  return data as FunnelState | null;
}

/** Per-phone lease, so a text and a video sent together are handled one after the other. */
async function lock(digits: string) {
  for (let i = 0; i < 25; i++) {
    const { data, error } = await db().rpc('mm_wa_funnel_lock', { p_secret: secret(), p_phone: digits });
    if (error || data !== false) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
}

/** Bot message: sent as a reply in the open 24h window, and saved to the inbox (/admin/inbox shows the whole chat). */
async function say(digits: string, text: string, buttons?: { sid: string; fallback: string }) {
  if (messagesPaused()) { console.warn('[paused] wa-funnel reply skipped'); return false; }
  try {
    const opts = { kind: 'chat', chat: true, statusCallback: `${siteUrl()}/api/twilio/status?kind=inbox_out` };
    let sid = '';
    if (buttons) {
      try { sid = await sendWhatsAppText(digits, text, { ...opts, contentSid: buttons.sid }); }
      catch (e) { console.error('[wa-funnel] buttons refused, sending text', e instanceof Error ? e.message : e); }
    }
    if (!sid) { text = buttons ? buttons.fallback : text; sid = await sendWhatsAppText(digits, text, opts); }
    await db().rpc('mm_inbox_add', { p_secret: secret(), p_phone: digits, p_name: null, p_dir: 'out', p_body: text, p_media: [], p_sid: sid, p_via: 'bot' });
    return true;
  } catch (e) { console.error('[wa-funnel] send', e instanceof Error ? e.message : e); return false; }
}

// ── Time (Israel) ──────────────────────────────────────────────────────────────────────────────────────────────────
const TZ = 'Asia/Jerusalem';
const offsetMin = (d: Date) => {
  const s = new Intl.DateTimeFormat('en-US', { timeZone: TZ, timeZoneName: 'longOffset' }).formatToParts(d).find((p) => p.type === 'timeZoneName')?.value || 'GMT+02:00';
  const m = s.match(/GMT([+-])(\d{2}):?(\d{2})?/);
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0)) : 120;
};
const israelDate = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d); // YYYY-MM-DD
const todayText = () => `${israelDate(new Date())} (${new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'long' }).format(new Date())})`;

/** The next hh:mm Israel time that is at least 30 minutes from `after`. */
function nextAt(hh: number, mm: number, after: Date) {
  for (let day = 0; day < 3; day++) {
    const [y, mo, d] = israelDate(new Date(after.getTime() + day * 86400_000)).split('-').map(Number);
    const guess = new Date(Date.UTC(y, mo - 1, d, hh, mm));
    const t = new Date(guess.getTime() - offsetMin(guess) * 60_000);
    if (t.getTime() >= after.getTime() + 30 * 60_000) return t;
  }
  return null;
}

/**
 * Reminders go out at 20:30 or 10:00 Israel time (whichever comes first, at least 30 minutes after the last message),
 * at most 2 per chat, and only inside the 24h window after the customer's last message (Meta allows free-form only then).
 * Example: stopped at 18:00 → 20:30, then 10:00 next morning. Stopped at 10:00 → 20:30 only (10:00 next day is 24h later).
 */
export function nextReminder(lastIn: string, sent: number, now = new Date()) {
  if (sent >= 2) return null;
  const base = new Date(Math.max(now.getTime(), new Date(lastIn).getTime()));
  const t = [nextAt(20, 30, base), nextAt(10, 0, base)].filter((x): x is Date => !!x).sort((x, y) => x.getTime() - y.getTime())[0];
  return t && windowLeftMs(lastIn, t.getTime()) > 0 ? t.toISOString() : null;
}

// ── Fallback parser (no AI key, or the AI call failed) ────────────────────────────────────────────────────────────
const yesNo = (t: string) => (/לא\s*יודע|אין\s*לי\s*מושג|not sure|don'?t know|no idea/i.test(t) ? 'unknown' : /^(לא|אין)\b|בלי|מדרגות|^no\b|stairs|without/i.test(t.trim()) ? 'no' : /^(כן|יש|בטח|אפשר|yes|yeah|yep|there is)/i.test(t.trim()) ? 'yes' : null);
const size = (t: string) => (/קטנ|small/i.test(t) ? 'small' : /גדול|large|big/i.test(t) ? 'large' : /בינונ|רגיל|medium|regular|normal/i.test(t) ? 'regular' : null);

function fallbackAddress(t: string, field: AddrField | null): Partial<AddrPatch> {
  const p: Partial<AddrPatch> = {};
  if (!field) { // opener: try to pick out what we can
    const first = t.split(/[,\n]/)[0].trim();
    const city = [...CITIES].sort((a, b) => b.length - a.length).find((c) => t.includes(c))
      || ((CITIES as string[]).includes(toHeCity(first)) ? toHeCity(first) : '') // an English city name
      || (areasOfCity(first).length ? first : '');
    if (city) p.city = city;
    const floor = t.match(/קומה\s*(-?\d+)/)?.[1] ?? t.match(/floor\s*(-?\d+)|(-?\d+)(?:st|nd|rd|th)?\s*floor/i)?.slice(1).find(Boolean) ?? (/קרקע|ground/i.test(t) ? '0' : null);
    if (floor != null) p.floor = floor;
    const street = t.replace(city, '').replace(first, '').split(/[,\n]/).map((s) => s.trim()).find((s) => /[א-תA-Za-z]+\s*\d+/.test(s) && !/קומה|מעלית|floor|elevator|lift|rooms?\b/i.test(s));
    if (street) p.address = street;
    const rm = t.match(/(\d{1,2})(?:[.,]5| וחצי)?\s*(?:חדרים|חד'?׳?)(?!\s*שינה)/)?.[1] ?? t.match(/(\d{1,2})(?:[.,]5)?\s*rooms?\b(?!\s*bed)/i)?.[1];
    if (rm && Number(rm) >= 1) p.rooms = (Number(rm) >= 6 ? 'r6' : `r${rm}`) as AddrPatch['rooms'];
    else if (/בית פרטי|קוטג|וילה|private house|cottage|villa/i.test(t)) p.rooms = 'house';
    if (/אין\s*מעלית|בלי\s*מעלית|מדרגות|no (elevator|lift)|without (an )?(elevator|lift)|stairs/i.test(t)) p.elevator = false; else if (/מעלית|elevator|lift/i.test(t)) { p.elevator = true; p.elevator_type = size(t); }
    return p;
  }
  const v = t.trim().slice(0, 120);
  if (field === 'city') p.city = toHeCity(v);
  if (field === 'address') p.address = v;
  if (field === 'floor') { const f = v.match(/-?\d+/)?.[0] ?? (/קרקע|ground/i.test(v) ? '0' : null); if (f != null) p.floor = f; }
  if (field === 'elevator') { const yn = yesNo(v); if (yn === 'no') p.elevator = false; else if (yn === 'yes' || size(v)) { p.elevator = true; p.elevator_type = size(v); } }
  if (field === 'elevator_type') p.elevator_type = size(v);
  if (field === 'crane') p.crane = yesNo(v) as AddrPatch['crane'];
  if (field === 'parking') { const n = Number(v.match(/[1-5]/)?.[0]); if (n) p.parking = PARKING_OPTIONS[n - 1].v; }
  if (field === 'rooms') { const r = roomsOf(tidy(v)); if (r?.rooms) p.rooms = r.rooms; }
  return p;
}

function fallbackWhen(t: string): Partial<When> | null {
  if (/גמיש|לא יודע|עוד לא|flexible|not sure|don'?t know/i.test(t)) return { date: '', date_flexible: true, time: '', time_flexible: true };
  const m = t.match(/(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?/);
  if (!m) return null;
  const now = new Date(israelDate(new Date()) + 'T12:00:00Z');
  let y = m[3] ? Number(m[3].length === 2 ? '20' + m[3] : m[3]) : now.getUTCFullYear();
  let d = new Date(Date.UTC(y, Number(m[2]) - 1, Number(m[1]), 12));
  if (!m[3] && d < now) d = new Date(Date.UTC(++y, Number(m[2]) - 1, Number(m[1]), 12));
  if (Number.isNaN(d.getTime())) return null;
  return { date: d.toISOString().slice(0, 10), date_flexible: false, time: /בוקר|morning/i.test(t) ? 'morning' : /צהר|midday|noon/i.test(t) ? 'noon' : /אחה|ערב|afternoon|evening/i.test(t) ? 'afternoon' : '', time_flexible: false };
}

const cleanName = (s: string | null | undefined) => (s || '').replace(/[^\p{L}\p{M}\s'"׳״-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 60);

// ── Lead ───────────────────────────────────────────────────────────────────────────────────────────────────────────
type Ctx = { digits: string; local: string; st: FunnelState; profile: string };

/** Create the lead on the first answer (this also runs the 30-day phone rule). */
async function ensureLead(c: Ctx): Promise<'ok' | 'recent' | 'invalid'> {
  if (c.st.lead_id) return 'ok';
  if (!/^05\d{8}$/.test(c.local)) return 'invalid';
  const lang = langOf(c.st.data);
  const name = (c.st.test ? 'QA וואטסאפ ' : '') + (cleanName(c.profile) || TX[lang].profileFallback);
  const { data, error } = await db().rpc('mm_create_lead', { p: {
    variant: 'chat', name, phone: c.local, status: 'partial', furthest_step: 1, ...(lang === 'en' ? { lang: 'en' } : {}),
    utm_source: c.st.test ? 'qa' : 'whatsapp', utm_medium: 'google_ads_message', utm_campaign: c.st.source || null,
    user_agent: 'whatsapp-chat',
    // Held from movers while funnel F is being tested (see lib/qa.ts → waFunnelLive).
    ...(waFunnelLive() ? {} : { entry: 'home' }),
  } });
  if (phoneRecent(error)) return 'recent';
  if (error || !data) { console.error('[wa-funnel] create lead', error); return 'invalid'; }
  const { id, token } = data as { id: string; token: string };
  c.st.lead_id = id; c.st.lead_token = token;
  await save(c.digits, { lead_id: id, lead_token: token });
  // The chat's first answer saved the lead with the customer's WhatsApp number: that is the conversion (lead_complete).
  // Opening the chat or tapping a WhatsApp button is not: nothing is sent until this point. Once per lead (lead_id guard above).
  ga(c, 'generate_lead', {});
  ga(c, 'lead_complete', {});
  return 'ok';
}

async function updateLead(c: Ctx, fields: Record<string, unknown>) {
  if (!c.st.lead_id) return null;
  const { data, error } = await db().rpc('mm_update_lead', { p_id: c.st.lead_id, p_token: c.st.lead_token, p: cleanLeadInput(fields) });
  if (error) console.error('[wa-funnel] update lead', error.message);
  return (data || null) as LeadRow | null;
}

/**
 * GA4 events for funnel F (server-side, lib/gaServer.ts). Same names and parameters as the web funnels, plus:
 *   ad_group / utm_campaign = F1 / F2 / F3 (which starter message, i.e. which Google Ads message asset), click_id_type = 'none'
 *   (a WhatsApp message-asset click carries no gclid into the chat, see TRACKING.md).
 * Events: wa_conversation_start (first message of a chat) → funnel_step … → generate_lead + lead_complete (lead saved with the phone) →
 *   wa_questionnaire_complete (all answers in) → lead_details_complete (backend saved it complete) → qualify_lead (lib/qualify.ts, once per lead).
 */
function ga(c: Ctx, event: string, params: Record<string, unknown>) {
  const all = {
    funnel: 'f', theme: 'whatsapp', variant_id: 'f-whatsapp', ad_group: c.st.source || '',
    utm_source: 'whatsapp', utm_medium: 'google_ads_message', utm_campaign: c.st.source || '', click_id_type: 'none',
    ...(c.st.lead_id ? { lead_id: c.st.lead_id } : {}), ...params,
  };
  if (c.st.test) { // keep GA4 reports clean; GA_DEBUG_LOG=1 shows what would have been sent (local tests)
    if (process.env.GA_DEBUG_LOG === '1') console.info('[ga:mp:test-not-sent]', event, JSON.stringify(all));
    return;
  }
  void gaEvent(c.digits, event, all);
}
const step = (c: Ctx, s: Step) => ga(c, 'funnel_step', { step_number: STEP_NO[s], step_name: `${STEP_NO[s]}_${GA_NAME[s]}` });

/** Download a WhatsApp video from Twilio and store it with the lead (same bucket and format as web uploads). */
async function storeVideo(c: Ctx, m: Media) {
  if (!c.st.lead_id) return false;
  try {
    const buf = Buffer.from(await (await fetchTwilioMedia(m.url)).arrayBuffer());
    const ext = m.type.includes('quicktime') ? 'mov' : m.type.includes('3gpp') ? '3gp' : 'mp4';
    const path = `${c.st.lead_id}/${Date.now()}-wa.${ext}`;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
    const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/movematch-videos/${path}`, {
      method: 'POST',
      headers: { apikey: key, ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}), 'Content-Type': m.type, 'x-upsert': 'false' },
      body: buf,
    });
    if (!r.ok) throw new Error(`storage ${r.status} ${(await r.text()).slice(0, 200)}`);
    await updateLead(c, { add_video: { path, parts: 1, size: buf.length, name: 'וואטסאפ' } });
    return true;
  } catch (e) { console.error('[wa-funnel] video', e instanceof Error ? e.message : e); return false; }
}

// ── The conversation ───────────────────────────────────────────────────────────────────────────────────────────────
export async function handleFunnelMessage(m: { digits: string; name: string; body: string; media: Media[]; inboxId: string; st: InboxState; state: FunnelState; operator?: boolean; payload?: string }) {
  const { digits, body, media } = m;
  const local = normalizePhone('+' + digits);
  const fresh = (m.state as { isNew?: boolean }).isNew;
  const afterDone = (m.state as { afterDone?: boolean }).afterDone;
  await lock(digits);
  // Re-read inside the lease: another message may have moved the chat on.
  let st = fresh ? null : ((await db().rpc('mm_wa_funnel_get', { p_secret: secret(), p_phone: digits })).data as FunnelState | null);
  const now = new Date().toISOString();
  const videos = media.filter((x) => x.type.startsWith('video/'));

  if (afterDone && st?.lead_id) { // a late video after the chat finished
    const c: Ctx = { digits, local, st, profile: m.name };
    if (videos.length) {
      let ok = 0;
      for (const v of videos) if (await storeVideo(c, v)) ok++;
      const row = await updateLead(c, {});
      if (ok && row) await notifyLead('video', row);
      const tx = TX[langOf(st.data)];
      await say(digits, ok ? tx.lateVideoOk : tx.lateVideoFail);
      await save(digits, {});
    } else {
      await save(digits, {});
      await forwardToOperator({ digits, name: m.name, body, media, id: m.inboxId, st: m.st }); // anything else: the normal inbox
    }
    return;
  }

  if (fresh || !st || st.status !== 'active') {
    const test = isQaStarter(body) || !!m.operator;
    const lang: Lang = isEnStarter(body.replace(/^\s*QA\b/i, '').trim()) ? 'en' : 'he';
    st = await save(digits, { reset: true, step: 'from', status: 'active', test, source: starterSource(body),
      data: { ask: 'from', profile: m.name, ...(lang === 'en' ? { lang } : {}) }, last_in: now, reminders: 0, next_reminder_at: null });
    if (!st) return;
    const c: Ctx = { digits, local, st, profile: m.name };
    ga(c, 'wa_conversation_start', { starter_variant: st.source || 'unknown', ...(lang === 'en' ? { site_lang: 'en' } : {}) });
    step(c, 'from');
    const hi = cleanName(m.name).split(' ')[0];
    // Two messages: the welcome (with consent and how to opt out), then the first question on its own.
    await say(digits, TX[lang].welcome(hi));
    await say(digits, questionText('from', lang));
    await save(digits, { next_reminder_at: nextReminder(now, 0) });
    return;
  }

  const c: Ctx = { digits, local, st, profile: m.name };
  const data: Data = { ...st.data };
  const lang = langOf(data), tx = TX[lang];
  let reply = '';
  let nextStep: Step = st.step;

  // Starter sent again in the middle of a chat (clicked the ad twice): just ask the current question again.
  if (isStarter(body) && !videos.length) {
    await sayQuestion(digits, tx.resume, data.ask, lang);
    await save(digits, { last_in: now, next_reminder_at: nextReminder(now, st.reminders) });
    return;
  }

  // Lead first (from the first answer): runs the 30-day rule and gives videos somewhere to go.
  const lead = await ensureLead(c);
  if (lead !== 'ok') {
    await say(digits, lead === 'recent' ? tx.recent : tx.invalid);
    await save(digits, { status: 'handoff', last_in: now, next_reminder_at: null });
    return;
  }

  // Videos are welcome at any step; they skip the video question later.
  let stored = 0;
  for (const v of videos) if (await storeVideo(c, v)) stored++;
  if (stored) data.videos = (data.videos || 0) + stored;
  if (videos.length && !stored) reply = tx.videoFail;
  else if (stored && st.step !== 'video') reply = tx.videoGot;
  let waitingForVideo = false;
  // Voice notes aren't transcribed (yet): ask to type or tap instead.
  if (!body.trim() && media.some((x) => x.type.startsWith('audio/'))) reply += tx.voice;

  const text = body.trim();
  const ask = data.ask || st.step;
  let reading: Reading | null = null;
  const readFor = async (asking: string) => (text ? (reading = await readAnswer({ asking, question: questionText(ask, lang), message: text, today: todayText(), lang })) : null);

  if (st.step === 'from' || st.step === 'to') {
    const side = st.step;
    const field = (ask.split('.')[1] as AddrField | undefined) || null;
    const tapped = m.payload ? buttonAnswer(m.payload) : null;
    const quick = !tapped && field && text ? quickAddress(field, text) : null;
    if (tapped || quick) data[side] = { ...(data[side] || {}), ...(tapped || quick) };
    else if (text) {
      const r = await readFor(`the ${side === 'from' ? 'origin (moving from)' : 'destination (moving to)'} address${field ? `, specifically: ${LABEL[field]}` : ''}`);
      const patch: Partial<AddrPatch> = r?.address ? r.address : r ? {} : fallbackAddress(text, field);
      const cur: Partial<Address> = { ...(data[side] || {}) };
      for (const [k, v] of Object.entries(patch)) if (v !== null && v !== undefined && v !== '') (cur as Record<string, unknown>)[k] = v;
      if (cur.elevator_type && cur.elevator == null) cur.elevator = true;
      if (cur.elevator === false) cur.elevator_type = '';
      data[side] = cur;
    }
    const need = missing(data[side], side);
    if (need) {
      data.ask = `${side}.${need}`;
    } else {
      nextStep = side === 'from' ? 'to' : 'when';
      data.ask = nextStep;
      await updateLead(c, { [side === 'from' ? 'move_from' : 'move_to']: data[side], ...(side === 'from' ? { city: data.from?.city } : {}), furthest_step: STEP_NO[nextStep] });
      step(c, nextStep);
    }
  } else if (st.step === 'when') {
    let w: Partial<When> | null = null;
    if (ask === 'when.time') { // the date is known; asking for the time of day
      let t = m.payload ? timeAnswer(m.payload) : null;
      if (!t && text) t = quickTime(text);
      if (!t && text) {
        const r = await readFor('the preferred time of day for the move (morning / noon / afternoon, or no preference)');
        if (r?.when && (r.when.time || r.when.time_flexible)) t = { time: r.when.time || '', time_flexible: !r.when.time };
      }
      if (t) w = { ...(data.when || {}), ...t };
    } else if (text) {
      w = quickWhen(text);
      if (!w) {
        const r = await readFor('the moving date (and preferred time of day)');
        w = r?.when ? { date: r.when.date || '', date_flexible: !!r.when.date_flexible, time: r.when.time || '', time_flexible: !!r.when.time_flexible } : r ? null : fallbackWhen(text);
      }
      if (w && !(w.date || w.date_flexible)) w = null;
      // A date without a time of day: ask for the time once (buttons) before moving on.
      if (w && w.date && !w.time && !w.time_flexible) { data.when = w; data.ask = 'when.time'; await updateLead(c, { move_when: w }); w = null; }
    }
    if (w) {
      data.when = w;
      nextStep = data.videos ? 'name' : 'video';
      data.ask = nextStep;
      await updateLead(c, { move_when: w, furthest_step: STEP_NO[nextStep] });
      step(c, nextStep);
    }
  } else if (st.step === 'video') {
    if (stored) {
      nextStep = 'name'; data.ask = 'name';
      reply += tx.videoNext;
      await updateLead(c, { furthest_step: STEP_NO.name });
      step(c, 'name');
    } else if (text) {
      const plainNo = tx.noVideoWords.test(tidy(text));
      const r = plainNo ? null : await readFor('a walk-through video of the apartment (the customer should send a video file)');
      const declined = plainNo || (r ? r.intent === 'decline_video' : tx.declineVideo.test(text));
      if (declined) {
        data.video_refusals = (data.video_refusals || 0) + 1;
        if (data.video_refusals >= 2 || tx.skipVideo.test(text)) {
          nextStep = 'name'; data.ask = 'name';
          reply += tx.noVideoOk;
          await updateLead(c, { video_skipped: true, furthest_step: STEP_NO.name });
          step(c, 'name');
        } else {
          reply += tx.videoWhy;
          await finish(c, data, nextStep, reply, now);
          return;
        }
      } else waitingForVideo = true;
    }
  } else if (st.step === 'name') {
    if (text) {
      const simple = quickName(text);
      const r = simple ? null : await readFor("the customer's name");
      // The name only: drop anything in brackets and extra remarks ("עזרא מנגד (זה ליד לא אמיתי)").
      const name = cleanName(simple || r?.name || text.replace(/\(.*?\)|\[.*?\]/g, ' ').split(/[,.\n-]/)[0]).split(' ').slice(0, 4).join(' ');
      if (name.length >= 2) {
        data.name = name;
        nextStep = 'done';
        ga(c, 'wa_questionnaire_complete', { has_video: (data.videos || 0) > 0 });
        const row = await updateLead(c, { name: (st.test ? 'QA ' : '') + name, status: 'complete', furthest_step: STEP_NO.done });
        if (row) {
          step(c, 'done');
          ga(c, 'lead_details_complete', { has_video: (row.videos?.length || 0) > 0 });
          const q = await markQualified(row);
          if (q.newly) ga(c, 'qualify_lead', { has_inventory: q.has_inventory });
          else if (!q.qualified) console.warn(`[wa-funnel] lead ${row.id} complete but not qualified: ${q.missing.join(', ')}`);
          const first = name.split(' ')[0];
          const held = row.entry === 'home';
          await say(digits, tx.done(first, row.tender_no, st.test, held, `${siteUrl()}${lang === 'en' ? '/en' : ''}/t/${row.client_code}`));
          await save(digits, { step: 'done', status: 'done', data: { ...data, ask: 'done' }, last_in: now, next_reminder_at: null });
          await onLeadComplete(row, { pingMovers: true });
          return;
        }
      }
    }
  }

  // Asked for a person: hand the chat to the operator's inbox.
  if ((reading as Reading | null)?.intent === 'human') {
    await say(digits, tx.human);
    await save(digits, { status: 'handoff', data, last_in: now, next_reminder_at: null });
    await forwardToOperator({ digits, name: m.name, body, media, id: m.inboxId, st: m.st, note: `🙋 ביקש/ה נציג באמצע הצ׳אט (משפך F)${lang === 'en' ? ' · 🇬🇧 באנגלית' : ''}` });
    return;
  }
  const rd = reading as Reading | null;
  if (rd?.intent === 'question' && rd.reply) reply += rd.reply + '\n\n';
  else if (waitingForVideo) reply += tx.waitingVideo;
  else if (nextStep === st.step && data.ask === ask && text && !stored) reply += tx.notUnderstood;
  await finish(c, data, nextStep, reply, now);
}

async function finish(c: Ctx, data: Data, nextStep: Step, prefix: string, now: string) {
  await sayQuestion(c.digits, prefix, data.ask, langOf(data));
  // At most 2 reminders per chat in total (they are not reset when the customer answers).
  await save(c.digits, { step: nextStep, data, last_in: now, next_reminder_at: nextReminder(now, c.st.reminders) });
}

// ── Reminders (app/api/cron/wa-funnel) ─────────────────────────────────────────────────────────────────────────────
export async function sendDueReminders() {
  const { data, error } = await db().rpc('mm_wa_funnel_claim_reminders', { p_secret: secret() });
  if (error) { console.error('[wa-funnel] reminders', error.message); return { due: 0, sent: 0 }; }
  const due = (data || []) as FunnelState[];
  let sent = 0;
  for (const f of due) {
    if (!windowLeftMs(f.last_in)) continue; // the 24h window closed: free-form is no longer allowed
    const hi = cleanName(f.data.name || f.data.profile).split(' ')[0];
    const lang = langOf(f.data);
    const prefix = f.reminders <= 1 ? TX[lang].remind1(hi) : TX[lang].remind2;
    if (await sayQuestion(f.phone, prefix, f.data.ask, lang)) sent++;
    await save(f.phone, { next_reminder_at: nextReminder(f.last_in, f.reminders) });
  }
  return { due: due.length, sent };
}


/** For local checks of the plain-code answer readers. */
export const __test = { quickAddress, quickWhen, quickTime, quickName };
