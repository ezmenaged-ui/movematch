import 'server-only';
import { db, LeadRow } from './db';
import { notifyLead, sendAll, siteUrl } from './notify';
import { tenderRef } from './publicLead';
import { elevatorText, roomsText, whenText } from './validate';
import { hasTemplate, sendWhatsApp, trySendSms, trySendWhatsApp, waEnabled, type TemplateKey } from './whatsapp';
import { moverAlertSms, operatorAlertSms } from './alertSms';
import { isHomeHeld, isQaEntry, isTestLead, waFunnelLive } from './qa';
import { areasOfCity, type Area } from './areas';
import { missingInfo } from './moverFormat';
import { EN_TAG, isEnLead } from './langTag';

type Addr = Record<string, unknown> | null | undefined;
const secret = () => process.env.MM_ADMIN_SECRET;
const operator = () => process.env.OPERATOR_WHATSAPP || '';
const nis = (n: number) => n.toLocaleString('he-IL');
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
const routeOf = (l: Pick<LeadRow, 'move_from' | 'move_to' | 'city'>) => `${(l.move_from?.city as string) || l.city || '?'} ← ${(l.move_to?.city as string) || '?'}`;

function floorText(a: Addr) {
  if (!a) return '';
  const f = a.floor ? `קומה ${a.floor}` : '';
  const e = a.elevator === false ? 'בלי מעלית' : elevatorText(a).replace('יש מעלית', 'עם מעלית');
  return [f, e].filter(Boolean).join(' ');
}

/** Short mover-safe description: floors, elevator, video (no name / phone / exact address). */
function moveDetails(l: LeadRow) {
  const from = floorText(l.move_from), to = floorText(l.move_to);
  const floors = from || to ? `${from || '?'} ← ${to || '?'}` : '';
  const video = l.videos?.length ? `סרטון מצורף (${l.videos.length})` : 'בלי סרטון';
  const n = (l.items?.list || []).reduce((s, i) => s + i.qty, 0);
  return [isEnLead(l) ? EN_TAG : '', roomsText(l.move_from), floors, n ? `רשימת ${n} פריטים` : '', video].filter(Boolean).join(', ');
}

/**
 * WhatsApp with an SMS backup: if Twilio refuses the WhatsApp now, SMS right away; if WhatsApp later reports it
 * couldn't deliver (e.g. sender disabled by Meta), /api/twilio/status sends the SMS then. Returns true if either went out.
 */
export async function alertWithSmsBackup(label: string, to: string, key: TemplateKey, vars: unknown[], callback: Record<string, string>, sms: string, opts: { test?: boolean; silent?: boolean } = {}) {
  if (!to || opts.silent) return false; // silent = /qa test area: no WhatsApp or SMS
  if (waEnabled() && !opts.test) { // test leads: SMS only, never WhatsApp
    try {
      await sendWhatsApp(to, key, vars, { statusCallback: `${siteUrl()}/api/twilio/status?${new URLSearchParams(callback)}` });
      return true;
    } catch (e) { console.error(`[whatsapp:${label}] → SMS`, e instanceof Error ? e.message : e); }
  }
  return trySendSms(`${label}-sms`, to, sms);
}

/**
 * Movers whose service areas include the lead's origin area. Strict: a mover with no areas, a lead whose origin city
 * we don't recognise, or a failed lookup → nobody (the operator alert says so and the operator routes by hand).
 */
async function routeByArea<M extends { id: string }>(l: LeadRow, movers: M[]): Promise<{ matched: M[]; areas: Area[]; note: string }> {
  const areas = areasOfCity((l.move_from?.city as string) || l.city);
  if (!movers.length) return { matched: [], areas, note: '' };
  if (!areas.length) return { matched: [], areas, note: 'אזור המוצא לא זוהה, לשלוח ידנית' };
  const { data, error } = await db().rpc('mm_admin_mover_areas', { p_secret: secret() });
  if (error) { console.error('[automations] mover areas (migration 013 applied?)', error); return { matched: [], areas, note: 'שגיאה בקריאת אזורי המובילים, לשלוח ידנית' }; }
  const byMover = new Map(((data || []) as { mover_id: string; areas: string[] }[]).map((r) => [r.mover_id, r.areas]));
  const matched = movers.filter((m) => (byMover.get(m.id) || []).some((a) => (areas as string[]).includes(a)));
  return { matched, areas, note: matched.length ? '' : `אין מובילים פעילים באזור ${areas.join(' / ')}` };
}

/**
 * Lead finished the full form/wizard:
 *  1. WhatsApp the active movers that serve the lead's origin area (once per lead) with the mover page link.
 *  2. WhatsApp the operator.
 *  3. Email the operator (existing behaviour).
 * Funnel A (callback only) has no move details, so movers are not pinged for it.
 */
export async function onLeadComplete(l: LeadRow, opts: { pingMovers: boolean }) {
  const site = siteUrl();
  const when = l.move_when ? whenText(l.move_when as never) : 'לא צוין';
  let moversSent = 0;
  let routeNote = '';

  if (opts.pingMovers && l.variant === 'chat' && !waFunnelLive()) {
    // Funnel F (WhatsApp chat) while it is being tested: no mover is alerted (test or not); the operator forwards real leads by hand.
    console.warn(`[wa-funnel] chat lead ${tenderRef(l)}: not sent to movers (funnel F is held until WA_FUNNEL_LIVE=1)`);
    routeNote = 'משפך F בבדיקה: לא נשלח למובילים, להעביר ידנית';
  } else if (opts.pingMovers && isHomeHeld(l) && !isTestLead(l)) {
    // Homepage while it is the owner's test area: no mover is alerted; the operator forwards real leads by hand.
    console.warn(`[home] homepage lead ${tenderRef(l)}: not sent to movers (homepage is the test area until HOME_LEADS_LIVE=1)`);
    routeNote = 'דף הבית: לא נשלח למובילים, להעביר ידנית';
  } else if (opts.pingMovers) {
    const { data, error } = await db().rpc('mm_claim_mover_ping', { p_secret: secret(), p_id: l.id });
    if (error) console.error('[automations] claim movers', error);
    const active = (data || []) as { id: string; name: string; company_name: string; phone: string; token: string }[];
    const { matched: movers, areas, note } = await routeByArea(l, active);
    routeNote = note || (areas.length ? `אזור ${areas.join(' / ')}` : '');
    console.info(`[automations] lead ${tenderRef(l)}: ${movers.length}/${active.length} active movers serve ${areas.join(' / ') || 'unknown area'}`);
    // Each mover gets a personal link (?m=token) so the offer form already knows their company and logo.
    if (isTestLead(l)) console.warn(`[qa] test lead ${tenderRef(l)}: mover alerts suppressed for ${movers.length} movers`);
    const results = isTestLead(l) ? [] : await Promise.all(movers.map((m) => {
      const hi = firstName(m.name) || m.company_name || 'שלום';
      const cb = { kind: 'mover_ping', lead: l.id, mover: m.id };
      const sms = moverAlertSms(l, m, site);
      // v2 (Utility template, link fixed in the template text) once approved; until then the original template.
      return hasTemplate('mover_new_lead_v2')
        ? alertWithSmsBackup('mover', m.phone, 'mover_new_lead_v2', [hi, `${tenderRef(l)} · ${routeOf(l)}`, when, moveDetails(l), `${l.share_token}?m=${m.token}`], cb, sms)
        : alertWithSmsBackup('mover', m.phone, 'mover_new_lead', [hi, `${tenderRef(l)} · ${routeOf(l)}`, when, moveDetails(l), `${site}/l/${l.share_token}?m=${m.token}`], cb, sms);
    }));
    moversSent = results.filter(Boolean).length;
  }

  await Promise.all([
    alertWithSmsBackup('op-lead', operator(), 'op_lead', [
      `${l.name}${isEnLead(l) ? ' (אנגלית)' : ''} · מכרז ${tenderRef(l)}`, l.phone, routeOf(l), when, String(l.videos?.length || 0) + (l.video_skipped ? ' (דילג, להתקשר)' : ''),
      opts.pingMovers ? `${moversSent}${routeNote ? ` (${routeNote})` : ''}` : '0 (משפך A, להתקשר ללקוח)', `${site}/admin`,
    ], { kind: 'op_lead', lead: l.id }, operatorAlertSms(l, site), { test: isTestLead(l), silent: isQaEntry(l) }),
    notifyLead('complete', l),
  ]);
}

type ClientOffers = { offers: { price: number }[] };

/**
 * A mover submitted or updated an offer:
 *  - New offer → WhatsApp the client (first offer: "first offer is in, more will follow"; later: "another offer").
 *  - Always → WhatsApp + email the operator.
 */
export async function onBid(args: {
  lead: LeadRow & { client_token: string }; isNew: boolean; bidCount: number;
  price: number; moverName: string; moverPhone: string; emailText: string;
}) {
  const { lead, isNew, price } = args;
  const site = siteUrl();
  const route = routeOf(lead);
  let clientStatus = isNew ? 'לא נשלח' : 'לא נשלח (עדכון של הצעה קיימת)';

  const { data: optedOut } = await db().rpc('mm_wa_opted_out', { p_secret: secret(), p_phone: lead.phone });
  if (isNew && optedOut) clientStatus = 'לא נשלח (הלקוח ביקש הסרה)';
  else if (isNew && isTestLead(lead)) clientStatus = 'לא נשלח (ליד בדיקה QA)';
  else if (isNew && waEnabled()) {
    const { data } = await db().rpc('mm_client_offers', { p_token: lead.client_token });
    const offers = ((data as ClientOffers | null)?.offers || []);
    const link = `${site}/t/${lead.client_code}`;
    const name = firstName(lead.name);
    let ok = false;
    if (offers.length <= 1) {
      ok = hasTemplate('client_first_offer_v2')
        ? await trySendWhatsApp('client-first', lead.phone, 'client_first_offer_v2', [name, route, nis(price), lead.client_code])
        : await trySendWhatsApp('client-first', lead.phone, 'client_first_offer', [name, route, nis(price), link]);
      clientStatus = ok ? 'נשלח (הצעה ראשונה)' : 'נכשל, לשלוח ידנית';
    } else {
      const best = Math.min(...offers.map((o) => o.price));
      ok = hasTemplate('client_new_offer_v2')
        ? await trySendWhatsApp('client-new', lead.phone, 'client_new_offer_v2', [name, nis(price), String(offers.length), lead.client_code])
        : await trySendWhatsApp('client-new', lead.phone, 'client_new_offer', [name, nis(price), String(offers.length), nis(best), link]);
      clientStatus = ok ? `נשלח (הצעה מס׳ ${offers.length})` : 'נכשל, לשלוח ידנית';
    }
  }

  // Operator gets offers by email only (WhatsApp per offer was switched off on request).
  await Promise.all([
    sendAll(args.emailText.split('\n')[0] + ` · ₪${price}`, args.emailText + `\nעדכון ללקוח בוואטסאפ: ${clientStatus}`, { event: 'bid', lead_id: lead.id, price, mover_phone: args.moverPhone }),
  ]);
}

export type ActiveMover = { id: string; name: string; company_name: string; phone: string; token: string; active?: boolean; status?: string };

/**
 * Who a manual send (/admin → "שליחה למובילים") goes to: the active movers serving the lead's origin area,
 * or every active mover when the area is unknown or has no mover (unfinished leads often have no city yet).
 */
export type MoverAreaRow = { mover_id: string; areas: string[] };

/** Pure version of the routing below, for previews in /admin (movers and their areas loaded once for the whole page). */
export function recipientsFrom(l: Pick<LeadRow, 'move_from' | 'city'>, movers: ActiveMover[], areaRows: MoverAreaRow[]) {
  const active = movers.filter((m) => m.active && m.phone);
  const areas = areasOfCity((l.move_from?.city as string) || l.city);
  const byMover = new Map(areaRows.map((r) => [r.mover_id, r.areas]));
  const matched = areas.length ? active.filter((m) => (byMover.get(m.id) || []).some((a) => (areas as string[]).includes(a))) : [];
  if (matched.length) return { movers: matched, scope: `אזור ${areas.join(' / ')}`, inArea: matched.length };
  return { movers: active, scope: areas.length ? `אין מובילים באזור ${areas.join(' / ')}, לכל המובילים הפעילים` : 'אזור לא ידוע, לכל המובילים הפעילים', inArea: 0 };
}

export async function manualRecipients(l: LeadRow) {
  const [{ data }, { data: areaRows }] = await Promise.all([
    db().rpc('mm_admin_movers', { p_secret: secret() }),
    db().rpc('mm_admin_mover_areas', { p_secret: secret() }),
  ]);
  return recipientsFrom(l, (data || []) as ActiveMover[], (areaRows || []) as MoverAreaRow[]);
}

/** Whether movers already got this lead automatically (then the manual send is not offered, so nobody is alerted twice). */
export const autoSentToArea = (l: LeadRow & { movers_pinged_at?: string | null }, inArea: number) =>
  !!l.movers_pinged_at && l.status === 'complete' && !isHomeHeld(l) && !(l.variant === 'chat' && !waFunnelLive()) && inArea > 0;

export type ManualSend = { ok: true; sent: number; total: number; scope: string } | { ok: false; reason: 'not_found' | 'test' | 'already' | 'no_movers' };

/**
 * The operator sends a lead to movers by hand, finished or not. Unfinished leads go out with a list of what is missing
 * (in the alert and on the mover pages). Once per lead (claimed in the DB), never for test leads. The client gets no
 * message now; they hear from us when the first offer comes in (onBid), as usual.
 */
export async function adminSendToMovers(id: string): Promise<ManualSend> {
  const { data } = await db().rpc('mm_admin_lead', { p_secret: secret(), p_id: id });
  const l = data as (LeadRow & { movers_pinged_at?: string | null; admin_sent_at?: string | null }) | null;
  if (!l) return { ok: false, reason: 'not_found' };
  if (isTestLead(l) || l.is_test) return { ok: false, reason: 'test' };
  if (l.admin_sent_at) return { ok: false, reason: 'already' };
  const { movers, scope, inArea } = await manualRecipients(l);
  if (autoSentToArea(l, inArea)) return { ok: false, reason: 'already' };
  if (!movers.length) return { ok: false, reason: 'no_movers' };
  const { data: claimed, error } = await db().rpc('mm_admin_send_to_movers', { p_secret: secret(), p_id: id, p_count: movers.length });
  if (error) console.error('[automations] manual send claim', error);
  if (!claimed) return { ok: false, reason: 'already' };

  const site = siteUrl();
  const when = l.move_when && Object.keys(l.move_when).length ? whenText(l.move_when as never) : 'לא צוין';
  const missing = missingInfo(l);
  // One line, no newlines: WhatsApp template variables may not contain line breaks.
  const details = [moveDetails(l), missing.length ? `חסרים פרטים: ${missing.join(', ')}` : ''].filter(Boolean).join(' · ') || 'פרטים בקישור';
  console.info(`[automations] manual send ${tenderRef(l)}: ${movers.length} movers (${scope}), missing: ${missing.join(', ') || 'nothing'}`);
  const results = await Promise.all(movers.map((m) => {
    const hi = firstName(m.name) || m.company_name || 'שלום';
    const cb = { kind: 'mover_ping', lead: l.id, mover: m.id };
    const sms = moverAlertSms(l, m, site) + (missing.length ? `\nחסר: ${missing.join(', ')}` : '');
    return hasTemplate('mover_new_lead_v2')
      ? alertWithSmsBackup('mover', m.phone, 'mover_new_lead_v2', [hi, `${tenderRef(l)} · ${routeOf(l)}`, when, details, `${l.share_token}?m=${m.token}`], cb, sms)
      : alertWithSmsBackup('mover', m.phone, 'mover_new_lead', [hi, `${tenderRef(l)} · ${routeOf(l)}`, when, details, `${site}/l/${l.share_token}?m=${m.token}`], cb, sms);
  }));
  return { ok: true, sent: results.filter(Boolean).length, total: movers.length, scope };
}

/**
 * Funnel H: the operator has logged the prices (/admin → addBidForMover) and tells the client once: WhatsApp template
 * client_first_offer_v2 with the best price and the tender page, or an SMS. Returns 'wa' | 'sms' | a reason it was not sent.
 */
export async function notifyOffersReady(id: string): Promise<'wa' | 'sms' | 'none' | 'qa' | 'optout' | 'failed'> {
  const { data } = await db().rpc('mm_admin_lead', { p_secret: secret(), p_id: id });
  const l = data as (LeadRow & { client_token: string }) | null;
  if (!l?.client_token || !l.client_code) return 'failed';
  if (isQaEntry(l)) return 'qa';
  const { data: od } = await db().rpc('mm_client_offers', { p_token: l.client_token });
  const offers = ((od as ClientOffers | null)?.offers || []);
  if (!offers.length) return 'none';
  const { data: optedOut } = await db().rpc('mm_wa_opted_out', { p_secret: secret(), p_phone: l.phone });
  if (optedOut) return 'optout';
  const best = Math.min(...offers.map((o) => o.price));
  const name = firstName(l.name);
  if (!isTestLead(l) && hasTemplate('client_first_offer_v2')
    && await trySendWhatsApp('client-offers-ready', l.phone, 'client_first_offer_v2', [name, routeOf(l), nis(best), l.client_code])) return 'wa';
  const sms = [
    `היי ${name}, הצעות המחיר להובלה שלך מוכנות: ${offers.length === 1 ? 'הצעה אחת' : `${offers.length} הצעות`}, החל מ-₪${nis(best)}.`,
    'לצפייה בכל ההצעות:', `${siteUrl()}/t/${l.client_code}`, 'צוות MoveMatch',
  ].join('\n');
  return (await trySendSms('client-offers-ready', l.phone, sms)) ? 'sms' : 'failed';
}
