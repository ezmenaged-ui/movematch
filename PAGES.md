# MoveMatch page map

Domain: `movematch.co.il`. Everything below hangs off that domain.

## 1. Funnels (14): 5 flows × 2 designs, plus G, H, I and J (photo only)

Each funnel starts on its landing page, where the client gives name and phone (the lead is saved right there). Then it continues on the funnel's own follow-up page. **photo** = real-photo design, **art** = illustrated design.

| # | Funnel | Landing page | Follow-up page | What the client does |
|---|---|---|---|---|
| 1 | A · photo | `/a/photo` | none (thank-you on the same page) | Name, phone, city. We call back. |
| 2 | A · art | `/a/art` | none | Same as A, illustrated design. |
| 3 | B · photo | `/b/photo` | `/b/steps` | Step-by-step wizard: from → to → when → items (picked from the room list, or added by the client). No video. |
| 4 | B · art | `/b/art` | `/b/steps` | Same as B, illustrated design. |
| 5 | C · photo | `/c/photo` | `/c/details` | One page with from, to, when and video (can be skipped: "we'll call you for the video"; no item list). |
| 6 | C · art | `/c/art` | `/c/details` | Same as C, illustrated design. |
| 7 | D · photo | `/d/photo` | `/d/steps` | Same wizard as B up to "when", then a **required video** step, then the item list (**optional**: filling it earns ₪50 off; marked "(רשות)" in the progress bar and counter, with a "not required" note under the list). |
| 8 | D · art | `/d/art` | `/d/steps` | Same as D, illustrated design. |
| 9 | E · photo | `/e/photo` | `/e/steps` | Same wizard as D up to "when", then **one information page**: the client picks a full ~3-minute walk-through video of the apartment **or** the item list (that one is required; the other can be added as an optional extra). Videos under 3 minutes get a warning but can still be sent. Adding the other one too earns ₪50 off. On desktop, a video filmed on the phone via the QR code sends the client back to the computer to finish (like D). |
| 10 | E · art | `/e/art` | `/e/steps` | Same as E, illustrated design. |
| 11 | G · photo | `/g/photo` | `/g/steps` | **Quick, details last** (since 30 Nov 2026): 1 the landing card asks where from: one free-text box "כתובת נוכחית" (street, number, city) with the floor beside it, and a yes/no elevator switch → 2 where to ("כתובת חדשה", the same). Google suggestions are offered but never required: any text is accepted (since 2 Dec 2026; before, a missing city stopped the page with a red message). The city is taken from a picked suggestion or the text (`cityInText` in `lib/areas.ts`) for routing; if none is found the lead goes to the operator to route by hand → 3 rooms in the current home (a dropdown) → 4 name + phone. No date, video, item list, house number, parking or elevator size. Nothing is saved until name + phone: the answers wait in the browser (`lib/quick.ts`); step 4 creates the lead and completes it at once (movers alerted). It does not fire `qualify_lead` (no date). Variant `quick` (migration 030). Hebrew only; `/g` → `/g/photo`; test copy `/qa/g/photo`. Pages 1–2 move on only when the client taps "המשך" (no auto-advance since 2 Dec 2026); the rooms dropdown on page 3 still moves on by itself. Under the hero, **"אלה המובילים שלנו"**: a card per public mover (logo, name, years, ratings, tagline; opens `/our-movers/<slug>` in a new tab) replaces "איך זה עובד" and "למה רק מובילים מדורגים" (`components/themed/MoversSection.tsx`); the faces strip links to it. |
| 12 | H · photo | `/h/photo` | `/h/steps` | **"We are not a moving company"** (since 4 Dec 2026): **G's exact steps** (from on the landing card → to → rooms → name + phone), worded as a concierge: one person from MoveMatch calls the client, checks prices with all our rated movers and shows every quote openly ("we do all the hard work"; since 4 Dec 2026 evening the page makes no promise that movers won't call). Headline "לא חברת הובלות. בודקים בשבילכם מחירים"; under the hero "אנחנו לא חברת הובלות", a four-step "איך זה עובד", then G's mover cards worded "המובילים שאנחנו בודקים מולם". Its own consent line and footer note ("נציג MoveMatch ייצור איתי קשר…"). Text: `concierge` in `lib/i18n/he.ts`. **Leads go to the operator only**: the moment name + phone are saved, an **SMS** (not WhatsApp) to `OPERATOR_WHATSAPP` and the lead email (`app/api/leads/route.ts`); the client gets the usual "request received" message with their tender page link (WhatsApp `client_tender_opened_v2`, or H's own SMS), where the page reads "אנחנו אוספים בשבילך הצעות מחיר"; **no mover is alerted** and completing it does not run `onLeadComplete`. To get prices: call the client, collect prices from movers, and log each one in `/admin` → lead → "הוספת הצעה בשם המוביל" (no message to anyone; a second price from the same mover replaces the first). On H's tender pages the client sees each price, date and note, but **the mover's name and logo are blurred stand-ins** and the contact details and rating links are removed on the server (`lib/tender.ts` → `maskOffer`); the client picks an offer with "אני רוצה את ההצעה הזו" (WhatsApp to the business number, lands in `/admin/inbox`). When all prices are in: "שליחת ההצעות ללקוח" sends one message (WhatsApp `client_first_offer_v2` with the lowest price, or SMS). The automatic "שליחה ל-N מובילים" still exists but sends movers the client's contact. Stored as variant `concierge` (migration 032) with `entry = 'home'`, so real movers don't see it in their panel; the operator can still send one to movers by hand from `/admin`. `/qa/h/photo`: email only. Hebrew only; `/h` → `/h/photo`. Code: `QuickCard` / `QuickSteps` with `funnel="h"`, `QUICK` in `lib/quick.ts` (own browser draft). |
| 13 | I · photo | `/i/photo` | `/i/steps` | **H's exact twin** (8 Dec 2026), a separate funnel for tracking only: same page, steps, texts and lead handling as H (operator only, no mover alerted, masked movers on the tender page, no countdown). Stored as variant `concierge_i` (migration 034); GA4 `funnel = 'i'`. **No Microsoft Clarity** on /i (owner's request). `/i` → `/i/photo`; test copy `/qa/i/photo`. |
| 14 | J · photo | `/j/photo` | `/j/steps` | **"Call us"** (8 Dec 2026): H's page and steps, plus a big green **"התקשרו אלינו עכשיו"** button at the top of the lead card, above the form and everything else (`components/themed/CallCta.tsx`), then "או השאירו פרטים ונחזור אליכם" and H's form. The button dials the owner's phone (`CALL_PHONE` env, default 054-6677361, `lib/callPhone.ts`); the number is never written on the page, only in the `tel:` link. A tap fires `call_click` in GA4. The form's leads work like H's (variant `call`, operator only). On phones the line under the call button is hidden so "המשך" stays above the fold. `/j` → `/j/photo`; test copy `/qa/j/photo`. `/j/<uuid>` is still the crew job sheet. |

**/f · E with a WhatsApp option** (`app/f/page.tsx`): funnel E's photo landing page, unchanged, plus a WhatsApp block at the top of the
lead card ("רוצים לספר לנו על המעבר בוואטסאפ?", green "המשיכו בוואטסאפ" button, then "או השאירו פרטים כאן" above E's form).
The button opens `wa.me/<LEGAL.whatsapp>` (the business number) with the starter `היי, הגעתי דרך MoveMatch ואני רוצה לקבל הצעות מחיר להובלה. אשמח לספר על המעבר שלי בוואטסאפ.`
prefilled (not sent). That starter starts the chat bot below, labelled **FL** (not F2). The form is E's form: saved as variant `choice`,
continues to `/e/steps`, same GA4 events as `e-photo`; tell /f leads apart by `leads.landing_path = '/f'` or GA4's landing page.

**Floating WhatsApp button** (`components/themed/WhatsAppFloat.tsx`): bottom-left on every landing page (`/`, `/a`…`/e` both designs, `/f`; not `/qa`).
Phone: a round green button that opens WhatsApp with `היי, הגעתי מהאתר של MoveMatch ואני רוצה הצעת מחיר להובלה.` typed (not sent).
Desktop: a "הצעת מחיר בוואטסאפ" pill that opens a panel with a WhatsApp Web button and a QR code for the phone. The chat runs as funnel F, labelled **FW**.

**English site (`/en`)**, left to right, its own root layout (`app/(en)/layout.tsx`; Hebrew pages are in `app/(he)/`, URLs unchanged):

| Page | What it is |
|---|---|
| `/en` | English homepage = funnel D, photo design. Held from movers like `/` (`entry = 'home'`) until `HOME_LEADS_LIVE=1`. |
| `/en/d/photo` → `/en/d/steps` | Funnel D in English (`/en/d` and `/en/d/art` forward to the photo page). |
| `/en/e/photo` → `/en/e/steps` | Funnel E in English. |
| `/en/f` | E in English with the WhatsApp option; the chat it opens runs in English. |
| `/en/t/<code>` (+ `/<n>`, `/all`, `/continue`) | The client's tender (offers) page in English. `/t/<code>` forwards there when the lead has `lang = 'en'`. |
| `/en/u/<id>` | Phone video upload (QR code) in English. |
| `/en/terms`, `/en/privacy` | English translations; the Hebrew versions prevail (stated on the page). |

- A language switch ("English" / "עברית") sits at the top of every landing page; D, E, `/f` and the homepage switch to their twin, A/B/C to `/en`. hreflang links tell Google the pairs are translations.
- Leads from `/en` are saved with `leads.lang = 'en'` (migration 029). Everything else is saved exactly as in Hebrew: English city names
  are converted to the Hebrew list (`lib/cities.ts`, also server-side in `lib/sanitize.ts`), item lists keep the Hebrew item names (`lib/itemsEn.ts` is display only).
- Movers and the operator see **"🇬🇧 הלקוח/ה דובר/ת אנגלית"**: in the mover WhatsApp/SMS alert details, on `/l/<token>`, in the mover panel, in `/admin` (tag "אנגלית") and in the operator email.
- Client messages: the "tender opened" **SMS** is English (`lib/clientSms.ts`). **WhatsApp templates stay Hebrew** until English Utility templates are approved by Meta (their `/t/<code>` link opens the English page).
- **WhatsApp chat in English**: a starter in English (the `/en` buttons, or anyone asking for a moving quote in English) runs funnel F in English (`lib/waFunnel.ts`, `data.lang = 'en'`): same questions as text (the tap buttons are Hebrew-only), English reminders, English tender link.
- Text lives in `lib/i18n/he.ts` and `lib/i18n/en.ts` (same keys, TypeScript checks). Pages that exist in Hebrew only (accessibility statement, our movers, movers' pages, admin) are linked as "(Hebrew)".

**Languages** (`lib/i18n/`): all landing-page text lives in `lib/i18n/he.ts`; components read it with `t(locale)`. To add a language, copy
`he.ts`, add it to `lib/i18n/index.ts`, and add a route that passes `locale`. The pages also survive Chrome Translate: `app/layout.tsx` has a
guard that stops React from crashing when a translator rewrites the page, and long translated headings wrap instead of spilling out
(`:lang(he)`-only `nowrap` in `app/landing.css`). The funnel steps, validation messages, emails and WhatsApp texts are still Hebrew-only.

**Funnel F · WhatsApp chat** (no page): the Google Ads WhatsApp button (message asset) opens a chat with a starter message
already typed, e.g. `היי, אני רוצה הצעת מחיר להובלה #G1` (`#G1` = ad-group code, saved as the lead's `utm_campaign`). There is one WhatsApp ad, starter `היי, אני רוצה הצעת מחיר להובלה.`, saved as
`utm_campaign` F2. The old variants (`…להובלה!`, `…להובלה בבקשה`, once F1 / F3) also count as F2. The customer taps
send and the bot asks, one at a time: from (incl. home size) → to → when → video → name (`lib/waFunnel.ts`; Claude reads the free-text answers, `lib/waAi.ts`).
Each address gets the same details as the web funnels; only what is missing is asked again. Done = a normal complete lead (`variant = 'chat'`):
tender opened, movers in the area alerted, the tender link sent in the chat. Reminders: at most 2 per chat, at 20:30 / 10:00, inside the
24h window only (`/api/cron/wa-funnel`, every 5 min). "נציג" hands the chat to `/admin/inbox`; "הסר" stops it. **Held from movers until `WA_FUNNEL_LIVE=1`** in Vercel: until then chat leads are stored with `entry = 'home'`
(real movers don't see them, no mover alert, the bot says the details are being passed on) and the operator forwards real ones by hand. Test: start the starter
with `QA` (or send it from the operator's phone) → QA test lead, nothing to movers. Closed questions use buttons; simple typed answers (a floor number, כן/לא, a city from the list, 15/12) are read by plain code,
and only free text goes to Claude Haiku 5.5. A date without a time of day gets one time question. Voice notes: "please type". Env: `ANTHROPIC_API_KEY` (without it a simple parser is used),
optional `WA_AI_MODEL` (default `claude-haiku-5-5`), `WA_CHAT_MAX` (bot replies per 10 min per customer, default 20), `GA4_API_SECRET` (server-side GA4 events).

**Homepage `/`** shows **D · photo** (same page as `/d/photo`), but for now it is the owner's **test area**: the client gets the
usual "tender opened" message and the operator gets the alert (phone + email), but **no mover is alerted** and real movers don't
see the lead in their panel (`entry = 'home'`, migration 023). Real ones are forwarded by hand from `/admin`.
To make the homepage live: set `HOME_LEADS_LIVE=1` in Vercel and redeploy.

**Test area `/qa`** (also `/QA`): a menu of all 14 funnels at `/qa/<funnel>/<theme>` (e.g. `/qa/b/art`; `/qa/b` → photo).
Safe to send to anyone: the lead is saved as a test lead (`entry = 'qa'`), the operator gets the **email only**, and **no WhatsApp
or SMS goes to anyone** (not the phone entered, not movers, not the operator). It skips the 30-day phone rule, sends no
GA4 / Google Ads events, and every page shows a purple "סביבת בדיקות" strip. Not indexed by Google.

**G's header photo on D, E and /f** (owner, 1 Dec 2026; Hebrew photo pages, not the homepage or /en): the landing page uses G's
photo (phones: the 180px strip `hero-g-mobile.webp` and a tighter card, so "המשך" is above the fold on regular phones; desktop:
`hero-g-desktop.webp`), and /d/steps and /e/steps use G's photo strip (`FlowShell strip`). The landing button reads **"המשך"**
(was "קבלו 5 הצעות בחינם"). On phones the floating WhatsApp button is hidden there and D / E show a round WhatsApp icon under the
button, as on G (`wa_cta_click`, placement `card`; /f keeps its WhatsApp block at the top of the card). CSS: `.g-look` / `.fl-stripped` in `app/landing.css`; rule in `ThemedLanding.tsx → gLook`.

**Address boxes (B, C, D, E, /f and G; Hebrew and English)** (`components/AddressBox.tsx`, since 30 Nov 2026): each address is one
free-text box "כתובת נוכחית" / "כתובת חדשה" (street, number and city) with the floor beside it, as in G (before: separate city, street
and house-number boxes in B–E). The rest of the step is unchanged (home size, elevator + size, parking). **Google address suggestions**
(Places API (New), `lib/googlePlaces.ts`) show under the box once `NEXT_PUBLIC_GOOGLE_MAPS_KEY` is set in Vercel (a browser key restricted
to the site's domains, with Places API (New) + Maps JavaScript API); without it the box is plain text. Google's script loads only when the box
is tapped; a request goes out after 3 letters and a short pause; the list carries Google's "Google Maps" attribution (required).
The city saved for routing: Google's city of a picked suggestion (always read in Hebrew), else the city in the text (Hebrew or English names,
`lib/addrCity.ts`), else, for "from", the city asked on the landing page. No city at all: a reminder once, then they may continue and the
operator routes by hand. Saved as `address` = `street` = the text, `number` = ''.

Every date box opens its calendar on a click anywhere on the box, not only on the calendar icon (`components/DatePickerOnClick.tsx`, site-wide).

Each uploaded video may be up to 4 minutes long (C, D, E and the phone upload page `/u`). Every video step shows the same filming guide (`VideoGuide` in `components/VideoUploader.tsx`).

**₪50 discount** = the client sent both a video of the apartment and the full item list (`/terms` §11, `/movers/terms` §5). Mover lead pages show a note when a lead qualifies.

**Home size (origin only)**: the "from" address starts with how many rooms the home has, Israeli count incl. the living room:
1–1.5 · 2–2.5 · 3–3.5 · 4–4.5 · 5–5.5 · 6+ · private house / cottage. Required in B, C, D, E (and their `/qa` and homepage copies); optional tiles
under the city on A's form; in F the bot asks it right after the street (tap pick-list `mm_chat_rooms`, or a typed "3", "3.5", "בית פרטי").
Stored as `move_from.rooms` (`r1`…`r6`, `house`; A saves `move_from = { city, rooms }`). Shown to movers (lead page, WhatsApp alert text, crew sheet) and in `/admin`.

**Every address (from and to)** asks, in two rows of two boxes: city + street, then house number + floor (since 21 Nov 2026; before that one "full address" box). Stored as `street` and `number`, plus `address` = "street number" for movers, emails and the crew sheet. Then: floor (always), elevator (yes / stairs only, the same two tiles on phone and desktop; with an elevator its size: small / medium / large; no apartment number since 21 Nov 2026) and **distance from truck parking to the entrance** (up to 10 m, 10–30, 30–60, 60–100, over 100 m / no parking), stored in `move_from` / `move_to` as `parking`. The **crane** question (yes / no / don't know) was removed on 22 Nov 2026 to shorten the funnels, in the web forms and in the WhatsApp chat; leads from before keep `crane`, and mover/admin pages show it only when it was answered.

Short addresses forward automatically, and tracking parameters (`?utm_…`) are kept:
`/a` → `/a/photo` · `/b` → `/b/photo` · `/c` → `/c/photo` · `/d` → `/d/photo` · `/e` → `/e/photo` · old `/wizard` → `/b/photo` · old `/form` → `/c/photo`.

## 2. Admin (1): you

| Page | What it is |
|---|---|
| `/admin` | All leads, mover offers, sending tenders to movers and clients. |
| `/admin` → lead card | **Manual send to movers** (migration 028): "שליחה ל-N מובילים" sends any lead, finished or not, once. It goes to the active movers of the origin area, or to all active movers when the area is unknown or has none. Unfinished leads go out with "חסרים פרטים: …" in the alert and on the mover pages. Not offered for test leads or leads already sent to their area automatically. The client gets no message until the first offer. **Videos**: "העלאת סרטון לליד" uploads a file; the search box finds a phone typed with dashes or +972. |
| `/admin` → tabs | **פתוחים / לא רלוונטיים / נסגרו** (migration 031, `leads.admin_state`; replaced the old "טופל" mark, whose leads moved to נסגרו). Each card has "לא רלוונטי", "נסגר", "החזרה לפתוחים" and **"מחיקת הליד"**: a soft delete (`deleted_at`) that hides the lead from every admin page (leads, money, funnels, inbox links); the row stays in the DB, so mover/client links and analytics keep working. To restore one: `update movematch.leads set deleted_at = null where id = …`. |
| `/admin/inbox` | WhatsApp inbox: messages sent to the business number (with images) and replies from the business number (24h window). Under each video a client sent: "הוספה לליד #…" copies it into their latest lead (matched by phone). |
| `/admin/movers` | Mover roster, sign-up approvals, ratings, panel logins (send access by email). |
| `/admin/movers/areas` | Tab "מי מקבל לפי אזור": which active movers receive a new tender per area (live from the DB, same rule as `routeByArea` in `lib/automations.ts`), a city checker (`?city=`), gaps, and a mover × area table. |
| `/login` | Admin password page (remembered for 180 days). |

## 3. Movers panel (1): each mover sees only their own data

| Page | What it is |
|---|---|
| `/movers` | New leads (open tenders, countdown). |
| `/movers/offers` | Offers sent and booked moves. |
| `/movers/history` | Closed tenders and finished moves. |
| `/movers/leads/…` | One lead: addresses, items, videos, client contact, offer form, "the client chose me". |
| `/movers/calendar` | Google-style week / day calendar (`?v=day`), filterable by employee (`?c=<crew ids>`, one colour each); tapping a slot or a job opens a pop-up editor. Google Calendar import and export. |
| `/movers/crew` | Employees, and their day schedule on WhatsApp (Hebrew / Russian). |
| `/movers/profile` | Company name, contact name, logo, password change. |
| `/movers/login` · `/movers/forgot` · `/movers/reset` · `/movers/password` | Sign-in, forgot password, reset link, first-login password. |
| `/movers/join` | **Public** sign-up form for new movers (no login). Service areas are required. |
| `/movers/terms` | **Public** mover agreement (commission, ₪50 discount, confidentiality), accepted at sign-up. |

Old `/mover/…` links forward to `/movers/…`.

## 4. Our movers (public, low-key)

| Page | What it is |
|---|---|
| `/our-movers` | Directory of the movers: logo, people, tagline, ratings, areas. Linked only from the footer ("המובילים שלנו") of the landing pages, the legal pages and the client tender pages. |
| `/our-movers/<slug>` | One mover's profile: who they are, facts, about, promises, services, customer quotes, links. "Show phone": the client leaves name + mobile, we log it in `movematch.mover_reveals` (attribution) and show the number. **Nothing is sent** on a reveal. |

A profile is shown only when the mover is **active, approved, not a demo, has a slug and the profile switch is on** (migration 023).
The admin edits everything in `/admin/movers` → "פרופיל ציבורי"; movers edit their own tagline, names, intro, about and services in `/movers/profile`
(phone numbers and links are stripped). Reveals are listed at the bottom of `/admin/movers`.
**Prospects** (`status = 'prospect'`): companies that haven't joined yet. Hidden, inactive, never get leads. When they sign up at `/movers/join`
with the same phone, the sign-up fills that row (profile kept) and it goes to approval.

## Pages opened from links in messages (not landing pages)

| Page | Who opens it | What it is |
|---|---|---|
| `/t/<code>` | Client | Their tender: all offers as they arrive. `/t/<code>/<n>` = one offer, `/all` = all offers, `/continue` = finish missing details. |
| `/l/<token>` | Mover (WhatsApp alert) | Lead details + offer form, without logging in to the panel. |
| `/j/<token>` | Crew member (WhatsApp) | Job sheet: hours, addresses with Waze, items. Add `?lang=ru` for Russian. |
| `/u/<id>` | Client | Film / upload the video from their phone (QR hand-off from desktop). |
| `/o/<token>` | Client | Old offers link; forwards to `/t/<code>`. |

## Legal

`/privacy` · `/terms` · `/accessibility` · `/movers/terms` (mover agreement). Drafts awaiting a lawyer: `LEGAL_REVIEW.md`.

## Lead routing

A completed lead goes only to active movers whose service areas include the lead's origin area (`lib/areas.ts` maps cities to areas;
areas are stored in `movematch.mover_service_areas`, migration 013, edited in `/admin/movers`). A lead from a city we don't recognise
goes to no mover; the operator alert says so.
