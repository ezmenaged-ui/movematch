import { AdminHero, AdminShell, StatCard } from '@/components/AdminShell';
import { headers } from 'next/headers';
import { Ban, CircleCheck, ChevronDown, Inbox, MessageCircle, Phone, RotateCcw, Send, Trash2, Truck, UserRoundX } from 'lucide-react';
import Link from 'next/link';
import { db, LeadRow } from '@/lib/db';
import { tenderRef } from '@/lib/publicLead';
import { ItemsTable } from '@/components/ItemsTable';
import { LeadsFilter } from '@/components/LeadsFilter';
import { conciergeLetter, craneText, elevatorText, isConcierge, parkingText, roomsText, whenText } from '@/lib/validate';
import { CloseCard, CopyButton } from '@/components/CopyButton';
import { addBidForMover, eraseLead, notifyClientOffers, sendLeadToMovers, setBidHidden, setLeadState } from './actions';
import { AdminVideoUpload, ConfirmButton, ConfirmSend } from '@/components/AdminLeadTools';
import { autoSentToArea, recipientsFrom, type ActiveMover, type MoverAreaRow } from '@/lib/automations';
import { isTestLead } from '@/lib/qa';
import { missingInfo } from '@/lib/moverFormat';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Leads · MoveMatch', robots: { index: false } };

type Bid = { id: string; lead_id: string; price: number; mover_phone: string; mover_name: string | null; available_date: string | null; available_flexible: boolean; note: string | null; hidden: boolean; created_at: string };
type Lead = LeadRow & { client_token: string; movers_pinged_at: string | null; movers_pinged_count: number | null; priority: number | null; admin_sent_at: string | null };
const SEND_ERR: Record<string, string> = { already: 'הליד כבר נשלח למובילים.', test: 'ליד בדיקה (QA): לא נשלח למובילים.', no_movers: 'אין מובילים פעילים.', not_found: 'הליד לא נמצא.' };
const PRIO: Record<number, string> = { 1: 'שירות פרימיום', 2: 'בעיקר שירות', 3: 'איזון', 4: 'בעיקר מחיר', 5: 'המחיר הנמוך' };

const BID_ERR: Record<string, string> = { input: 'חסר מוביל או מחיר (100 עד 200,000 ₪)', closed: 'המכרז נסגר (עברו 12 שעות מהשליחה למובילים)', db: 'שגיאה בשמירה, נסו שוב' };
const NOTIFY_MSG: Record<string, string> = {
  wa: '✅ נשלחה ללקוח הודעת וואטסאפ עם ההצעות.', sms: '✅ נשלח ללקוח SMS עם ההצעות.', none: '⚠️ לא נשלח: אין הצעות מוצגות.',
  qa: 'ליד מסביבת הבדיקות: לא נשלח דבר.', optout: '⚠️ לא נשלח: הלקוח ביקש הסרה.', failed: '⚠️ השליחה נכשלה. כדאי לבדוק את לוג Twilio.',
};
const V: Record<string, string> = { a: 'A · חזרה', wizard: 'B · פריטים', form: 'C · טופס', items: 'D · פריטים+סרטון', choice: 'E · סרטון או פריטים', chat: 'F · וואטסאפ', quick: 'G · מהיר', concierge: 'H · בודקים בשבילך', concierge_i: 'I · תאום H', call: 'J · התקשרו אלינו' };
const fmt = (d: string) => new Date(d).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', dateStyle: 'short', timeStyle: 'short' });
const dShort = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' });
const wa = (phone: string, text?: string) => `https://wa.me/972${phone.replace(/^0/, '')}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
const cityOf = (a: Record<string, unknown> | null) => (a?.city as string) || '';
const elev = (v: unknown) => (v === true ? 'יש מעלית' : v === false ? 'מדרגות בלבד' : 'לא צוין');
const bidDate = (b: Bid) => (b.available_flexible ? 'גמיש' : b.available_date ? dShort(b.available_date) : '—');

function Addr({ title, a, fallback }: { title: string; a: Record<string, unknown> | null; fallback?: string | null }) {
  return (
    <div className="adm-box">
      <h4>{title}</h4>
      {!a && !fallback ? <span className="muted">—</span> : (
        <dl className="adm-dl">
          {roomsText(a) && <><dt>גודל</dt><dd><b>{roomsText(a)}</b></dd></>}
          <dt>עיר</dt><dd>{cityOf(a) || fallback || '—'}</dd>
          <dt>כתובת</dt><dd>{(a?.address as string) || '—'}</dd>
          <dt>קומה / דירה</dt><dd>{(a?.floor as string) || '—'} / {(a?.apartment as string) || '—'}</dd>
          <dt>מעלית</dt><dd>{elevatorText(a) || elev(a?.elevator)}</dd>
          {craneText(a) && <><dt>מנוף</dt><dd>{craneText(a)}</dd></>}
          <dt>חניה למשאית</dt><dd>{parkingText(a).replace('חניה למשאית: ', '') || '—'}</dd>
        </dl>
      )}
    </div>
  );
}

const STATUS: Record<string, string> = { complete: 'מלאים', partial: 'לא סיימו', offers: 'עם הצעות' };
// Admin tabs: every lead is open (admin_state null), not relevant or closed. Erased leads never reach this page.
const TABS = [{ v: 'open', label: 'פתוחים' }, { v: 'irrelevant', label: 'לא רלוונטיים' }, { v: 'closed', label: 'נסגרו' }] as const;
type Tab = (typeof TABS)[number]['v'];
const tabOf = (l: { admin_state?: string | null }): Tab => (l.admin_state === 'irrelevant' || l.admin_state === 'closed' ? l.admin_state : 'open');

export default async function Admin({ searchParams }: { searchParams: Promise<{ q?: string; f?: string; v?: string; t?: string; open?: string; sent?: string; of?: string; senderr?: string; bidok?: string; biderr?: string; notified?: string }> }) {
  const sp = await searchParams;
  const q = (sp.q || '').trim();
  const fs = (sp.f || '').split(',').filter((x) => STATUS[x]);
  const vs = (sp.v || '').split(',').filter((x) => V[x]);
  const tab: Tab = TABS.some((x) => x.v === sp.t) ? (sp.t as Tab) : 'open';
  const [{ data, error }, { data: bidData }] = await Promise.all([
    db().rpc('mm_admin_list', { p_secret: process.env.MM_ADMIN_SECRET, p_limit: 500 }),
    db().rpc('mm_admin_bids', { p_secret: process.env.MM_ADMIN_SECRET }),
  ]);
  if (error) return <main style={{ padding: 24 }}>שגיאה בטעינת לידים: {error.message}</main>;
  const allLeads = (data || []) as Lead[];
  const bidsBy = new Map<string, Bid[]>();
  for (const b of (bidData || []) as Bid[]) bidsBy.set(b.lead_id, [...(bidsBy.get(b.lead_id) || []), b]);

  const h = await headers();
  const origin = `https://${h.get('x-forwarded-host') || h.get('host')}`;

  const tabCount = (t: Tab) => allLeads.filter((l) => tabOf(l) === t).length;
  const tabHref = (t: Tab) => {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    if (sp.f) p.set('f', sp.f);
    if (sp.v) p.set('v', sp.v);
    if (t !== 'open') p.set('t', t);
    return `/admin${p.toString() ? `?${p}` : ''}`;
  };
  const leads = allLeads.filter((l) => {
    if (tabOf(l) !== tab) return false;
    if (vs.length && !vs.includes(l.variant)) return false;
    if (fs.length && !fs.some((x) =>
      (x === 'complete' && l.status === 'complete') || (x === 'partial' && l.status === 'partial') ||
      (x === 'offers' && (bidsBy.get(l.id) || []).length > 0))) return false;
    if (q) {
      const hay = `${l.name} ${l.phone} ${l.city || ''} ${cityOf(l.move_from)} ${cityOf(l.move_to)} ${l.tender_no || ''}`;
      // A phone typed with dashes, spaces or +972 still finds the lead (phones are stored as 05XXXXXXXX).
      const digits = q.replace(/\D/g, '').replace(/^972/, '0');
      if (!hay.includes(q) && !(digits.length >= 6 && /^[\d\s+()-]+$/.test(q) && l.phone.includes(digits))) return false;
    }
    return true;
  });
  const [{ data: moverData }, { data: areaData }] = await Promise.all([
    db().rpc('mm_admin_movers', { p_secret: process.env.MM_ADMIN_SECRET }),
    db().rpc('mm_admin_mover_areas', { p_secret: process.env.MM_ADMIN_SECRET }),
  ]);
  const movers = (moverData || []) as (ActiveMover & { status: string })[];
  const areaRows = (areaData || []) as MoverAreaRow[];
  // Who the operator can log a price for: every mover that signed up and was approved (active first), not prospects or pending.
  const bidMovers = movers.filter((m) => m.token && m.status !== 'pending' && m.status !== 'prospect')
    .sort((a, b) => Number(!!b.active) - Number(!!a.active) || (a.company_name || a.name).localeCompare(b.company_name || b.name, 'he'));
  const pending = movers.filter((m) => m.status === 'pending').length;
  const nComplete = allLeads.filter((l) => l.status === 'complete').length;
  const nOffers = allLeads.filter((l) => (bidsBy.get(l.id) || []).length).length;
  const nOpen = tabCount('open');

  const stats = (['a', 'wizard', 'form', 'items', 'choice', 'quick', 'concierge', 'concierge_i', 'call'] as const).map((v) => {
    const ls = allLeads.filter((l) => l.variant === v);
    const c = ls.filter((l) => l.status === 'complete').length;
    return { v, total: ls.length, complete: c, rate: ls.length ? Math.round((c / ls.length) * 100) : 0 };
  });

  return (
    <AdminShell active="leads" title="לידים" counts={{ leads: allLeads.length, movers: movers.length - pending, pending }}>
      <AdminHero kicker="סביבת ניהול" title="לידים" sub="כל הפניות, ההצעות מהמובילים והמעקב אחרי כל הובלה." />
      <div className="mmx-stats">
        <StatCard icon={<Inbox size={20} />} n={allLeads.length} label="לידים" />
        <StatCard icon={<CircleCheck size={20} />} n={nComplete} label="השלימו פרטים" />
        <StatCard icon={<Send size={20} />} n={nOffers} label="עם הצעות מחיר" />
        <StatCard icon={<UserRoundX size={20} />} n={nOpen} label="פתוחים" />
      </div>
      <div className="mmx-funnels">
        {stats.filter((x) => x.total).map((x) => <span key={x.v}>משפך {V[x.v]}: <b>{x.total}</b> · {x.rate}% השלמה</span>)}
      </div>

      <div className="mmx-bar">
        <h2>פניות {leads.length !== tabCount(tab) ? `(${leads.length} מתוך ${tabCount(tab)})` : ''}</h2>
        <LeadsFilter statuses={Object.entries(STATUS).map(([v, label]) => ({ v, label }))} funnels={Object.entries(V).map(([v, label]) => ({ v, label }))} />
      </div>
      <nav className="mmx-tabs" aria-label="סוג לידים">
        {TABS.map((x) => <Link key={x.v} href={tabHref(x.v)} className={x.v === tab ? 'on' : ''} aria-current={x.v === tab ? 'page' : undefined} scroll={false}>{x.label} <b>{tabCount(x.v)}</b></Link>)}
      </nav>
      {sp.sent !== undefined && <p className="adm-flash ok" role="status">{sp.sent === sp.of ? `✅ הליד נשלח ל-${sp.of} מובילים.` : `⚠️ נשלח ל-${sp.sent} מתוך ${sp.of} מובילים. לשאר לא יצא וואטסאפ וגם לא SMS: כדאי לבדוק את לוג Twilio.`}</p>}
      {sp.senderr && <p className="adm-flash warn" role="alert">⚠️ לא נשלח: {SEND_ERR[sp.senderr] || sp.senderr}</p>}
      {sp.bidok && <p className="adm-flash ok" role="status">✅ ההצעה נשמרה ומופיעה בדף המכרז של הלקוח. לא נשלחה הודעה לאף אחד.</p>}
      {sp.biderr && <p className="adm-flash warn" role="alert">⚠️ ההצעה לא נשמרה: {BID_ERR[sp.biderr] || sp.biderr}</p>}
      {sp.notified && <p className={`adm-flash ${sp.notified === 'wa' || sp.notified === 'sms' ? 'ok' : 'warn'}`} role="status">{NOTIFY_MSG[sp.notified] || sp.notified}</p>}
      {leads.length === 0 && <div className="mmx-empty">אין פניות שמתאימות לסינון.</div>}

      <div className="adm-list">
        {leads.map((l) => {
          const bids = bidsBy.get(l.id) || [];
          const visible = bids.filter((b) => !b.hidden);
          const ref = tenderRef(l);
          const from = cityOf(l.move_from) || l.city || '';
          const to = cityOf(l.move_to);
          const route = `${from || '?'} ← ${to || '?'}`;
          const moverLink = `${origin}/l/${l.share_token}`;
          const clientLink = l.client_code ? `${origin}/t/${l.client_code}` : `${origin}/o/${l.client_token}`;
          const moverMsg = `מכרז הובלה חדש ${ref}: ${route}${l.move_when ? ` · ${whenText(l.move_when as never)}` : ''}\nכל הפרטים, הסרטונים והגשת הצעת מחיר:\n${moverLink}`;
          const firstName = l.name.split(' ')[0];
          const clientMsg = `היי ${firstName}, ${visible.length === 1 ? 'התקבלה הצעה' : `התקבלו ${visible.length} הצעות`} במכרז ההובלה שלך מס׳ ${ref} (${route}). אפשר לראות ולבחור כאן:\n${clientLink}`;
          return (
            <details key={l.id} id={`lead-${l.id}`} open={sp.open === l.id || undefined} className={`adm-lead ${tabOf(l) === 'open' ? '' : tabOf(l)}`}>
              <summary>
                <span className="adm-ico" aria-hidden><Truck size={20} strokeWidth={1.75} /></span>
                <span className="adm-route">{route}<small>מכרז #{ref}</small></span>
                <span className="adm-name"><b>{l.name}</b><small>{l.phone}</small></span>
                <span className="adm-when"><b>{fmt(l.created_at)}</b></span>
                <span className="adm-tags">
                  <span className={`adm-tag ${l.status === 'complete' ? 'ok' : 'warn'}`}>{l.status === 'complete' ? 'מלא' : `חלקי · שלב ${l.furthest_step}`}</span>
                  <span className="adm-tag">{V[l.variant]}</span>
                  {l.lang === 'en' && <span className="adm-tag">🇬🇧 אנגלית</span>}
                  {l.videos.length > 0 && <span className="adm-tag">🎥 {l.videos.length}</span>}
                  {l.video_skipped && <span className="adm-tag warn">להתקשר לסרטון</span>}
                  {bids.length > 0 && <span className="adm-tag ok">💰 {bids.length} · מ־₪{Math.min(...bids.map((b) => b.price)).toLocaleString('he-IL')}</span>}
                  {l.priority && <span className="adm-tag">{l.priority <= 2 ? '⭐' : l.priority >= 4 ? '₪' : '⚖️'} {PRIO[l.priority]}</span>}
                  {tabOf(l) === 'irrelevant' && <span className="adm-tag">לא רלוונטי</span>}
                  {tabOf(l) === 'closed' && <span className="adm-tag ok">נסגר</span>}
                </span>
                <ChevronDown size={18} className="adm-chev" aria-hidden />
              </summary>

              <div className="adm-body">
                <div className="adm-grid">
                  <div className="adm-box">
                    <h4>לקוח</h4>
                    <dl className="adm-dl">
                      <dt>שם</dt><dd>{l.name}</dd>
                      <dt>טלפון</dt><dd><a href={`tel:${l.phone}`} dir="ltr">{l.phone}</a></dd>
                      <dt>מתי</dt><dd>{whenText(l.move_when as never) || '—'}</dd>
                      <dt>מקור</dt><dd>{[l.utm_source, l.utm_medium, l.utm_campaign].filter(Boolean).join(' / ') || '—'}</dd>
                      <dt>מכרז</dt><dd>{ref}</dd>
                      <dt>העדפה</dt><dd>{l.priority ? `${PRIO[l.priority]} (${l.priority}/5)` : '—'}</dd>
                    </dl>
                    <div className="adm-actions">
                      <a className="btn btn-secondary adm-btn" href={`tel:${l.phone}`}><Phone size={14} /> התקשרות</a>
                      <a className="btn btn-secondary adm-btn" href={wa(l.phone)} target="_blank" rel="noreferrer"><MessageCircle size={14} /> וואטסאפ</a>
                    </div>
                  </div>
                  <Addr title="מאיפה" a={l.move_from} fallback={l.city} />
                  <Addr title="לאן" a={l.move_to} />
                </div>

                {l.items?.list?.length ? <div className="adm-box"><h4>פריטים</h4><ItemsTable items={l.items} /></div> : null}
                <div className="adm-box">
                  <h4>סרטונים ({l.videos.length})</h4>
                  {l.videos.length > 0 && (
                    <div className="adm-videos">
                      {l.videos.map((v) => {
                        const src = `/admin/video?path=${encodeURIComponent(v.path)}&parts=${v.parts || 1}`;
                        return (
                          <figure key={v.path}>
                            <video controls preload="none" playsInline src={src} />
                            <figcaption><a href={`${src}&download=1`}>הורדה</a></figcaption>
                          </figure>
                        );
                      })}
                    </div>
                  )}
                  <p className="small muted" style={{ margin: '8px 0 0' }}>סרטון שהלקוח שלח בוואטסאפ: מוסיפים מתיבת ההודעות (כפתור &quot;הוספה לליד&quot; ליד הסרטון).</p>
                  <div className="adm-actions">
                    <AdminVideoUpload leadId={l.id} />
                    <a className="btn btn-secondary adm-btn" href={`/admin/inbox?p=972${l.phone.replace(/^0/, '')}`}><MessageCircle size={14} /> השיחה בוואטסאפ</a>
                  </div>
                </div>

                <div className="adm-box">
                  <h4>1. שליחה למובילים</h4>
                  <p className="small muted" style={{ margin: '0 0 8px' }}>דף ההובלה. מובילים מאושרים (מהקישור האישי) רואים בו גם את שם הלקוח והטלפון, ומגישים הצעת מחיר.</p>
                  {l.movers_pinged_at && l.movers_pinged_count ? <p className="small" style={{ margin: '0 0 8px' }}>✅ נשלח אוטומטית בוואטסאפ ל-{l.movers_pinged_count} מובילים ({fmt(l.movers_pinged_at)})</p> : null}
                  {l.admin_sent_at && <p className="small" style={{ margin: '0 0 8px' }}>✅ נשלח ידנית ממסך הניהול ({fmt(l.admin_sent_at)})</p>}
                  {(() => {
                    if (l.admin_sent_at) return null;
                    if (isTestLead(l) || l.is_test) return <p className="small muted" style={{ margin: '0 0 8px' }}>ליד בדיקה (QA): לא נשלח למובילים.</p>;
                    const r = recipientsFrom(l, movers, areaRows);
                    if (autoSentToArea(l, r.inArea)) return null;
                    const missing = missingInfo(l);
                    return (
                      <form action={sendLeadToMovers} className="adm-send">
                        <input type="hidden" name="id" value={l.id} />
                        <input type="hidden" name="q" value={q} />
                        {missing.length > 0 && <p className="small" style={{ margin: '0 0 6px' }}>⚠️ חסרים פרטים: <b>{missing.join(', ')}</b>. המובילים יראו את הרשימה הזו בהודעה ובדף ההובלה.</p>}
                        <p className="small muted" style={{ margin: '0 0 6px' }}>יישלח ל-{r.movers.length} מובילים ({r.scope}). פעם אחת בלבד.</p>
                        {r.movers.length > 0 && <ConfirmSend label={`שליחה ל-${r.movers.length} מובילים`} question={`לשלוח את מכרז ${ref} ל-${r.movers.length} מובילים (${r.scope})?${missing.length ? `\nחסרים: ${missing.join(', ')}` : ''}\nאי אפשר לבטל.`} />}
                      </form>
                    );
                  })()}
                  <div className="adm-link"><a href={moverLink} target="_blank" rel="noreferrer" dir="ltr">{moverLink}</a></div>
                  <div className="adm-actions">
                    <CopyButton text={moverLink} label="העתקת קישור" />
                    <CopyButton text={moverMsg} label="העתקת הודעה למוביל" />
                    <a className="btn btn-secondary adm-btn" href={`https://wa.me/?text=${encodeURIComponent(moverMsg)}`} target="_blank" rel="noreferrer"><MessageCircle size={14} /> שליחה למוביל בוואטסאפ</a>
                  </div>
                </div>

                <div className="adm-box">
                  <h4>2. הצעות שהתקבלו ({bids.length})</h4>
                  {bids.length === 0 && <span className="muted">עוד אין הצעות.</span>}
                  {/* The operator logs a price on behalf of a mover (funnel H). Nothing is sent; the client sees it on the tender page. */}
                  <form action={addBidForMover} className="adm-addbid">
                    <input type="hidden" name="id" value={l.id} />
                    <input type="hidden" name="share" value={l.share_token} />
                    <input type="hidden" name="q" value={q} />
                    <select name="mover" required defaultValue="" aria-label="מוביל">
                      <option value="" disabled>מוביל…</option>
                      {bidMovers.map((m) => <option key={m.id} value={m.token}>{m.company_name || m.name}{m.active ? '' : ' (לא פעיל)'}</option>)}
                    </select>
                    <input name="price" inputMode="numeric" required placeholder="מחיר ₪ (כולל מע״מ)" aria-label="מחיר" />
                    <input name="date" type="date" aria-label="תאריך פנוי" />
                    <label className="small"><input type="checkbox" name="flexible" /> תאריך גמיש</label>
                    <input name="note" placeholder="הערה ללקוח (לא חובה)" aria-label="הערה" />
                    <button type="submit" className="btn btn-secondary adm-btn">הוספת הצעה בשם המוביל</button>
                  </form>
                  <p className="small muted" style={{ margin: '4px 0 8px' }}>{isConcierge(l.variant) ? `משפך ${conciergeLetter(l.variant)}: הלקוח רואה את המחיר בלי שם ולוגו המוביל.` : 'הלקוח רואה את ההצעה עם שם המוביל ופרטי הקשר שלו.'} מחיר חדש מאותו מוביל מחליף את הקודם. לא נשלחת הודעה.</p>
                  {bids.length === 0 ? null : (
                    <div className="adm-bids">
                      {bids.map((b) => {
                        const offerTxt = `הצעה להובלה שלך (${route}): ₪${b.price.toLocaleString('he-IL')}${b.available_flexible ? ', תאריך גמיש' : b.available_date ? `, פנוי ב־${dShort(b.available_date)}` : ''}${b.note ? `. ${b.note}` : ''}`;
                        return (
                          <div key={b.id} className={`adm-bid ${b.hidden ? 'hidden' : ''}`}>
                            <div className="adm-bid-main">
                              <b className="adm-price">₪{b.price.toLocaleString('he-IL')}</b>
                              <span>{b.mover_name || 'מוביל'} · <a href={`tel:${b.mover_phone}`} dir="ltr">{b.mover_phone}</a> · <a href={wa(b.mover_phone)} target="_blank" rel="noreferrer">WA</a></span>
                              <span className="muted">תאריך: {bidDate(b)}</span>
                              {b.note && <span className="muted">“{b.note}”</span>}
                              {b.hidden && <span className="adm-tag warn">מוסתר מהלקוח</span>}
                            </div>
                            <div className="adm-actions">
                              <CopyButton text={offerTxt} label="העתקה ללקוח" />
                              <a className="btn btn-secondary adm-btn" href={wa(l.phone, offerTxt)} target="_blank" rel="noreferrer"><MessageCircle size={14} /> שליחה ללקוח</a>
                              <form action={setBidHidden.bind(null, b.id, !b.hidden)}><button className="btn btn-secondary adm-btn" type="submit">{b.hidden ? 'הצגה ללקוח' : 'הסתרה מהלקוח'}</button></form>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="adm-box">
                  <h4>3. דף המכרז של הלקוח</h4>
                  <p className="small muted" style={{ margin: '0 0 8px' }}>כל ההצעות המוצגות ({visible.length}), בלי פרטי המובילים. הלקוח בוחר הצעה ופונה אליכם בוואטסאפ.</p>
                  <div className="adm-link"><a href={clientLink} target="_blank" rel="noreferrer" dir="ltr">{clientLink}</a></div>
                  <div className="adm-actions">
                    <CopyButton text={clientLink} label="העתקת קישור" />
                    <CopyButton text={clientMsg} label="העתקת הודעה ללקוח" />
                    <a className="btn btn-primary adm-btn" href={wa(l.phone, clientMsg)} target="_blank" rel="noreferrer"><MessageCircle size={14} /> שליחה ללקוח בוואטסאפ</a>
                  </div>
                  {isConcierge(l.variant) && visible.length > 0 && (
                    <form action={notifyClientOffers} className="adm-send">
                      <input type="hidden" name="id" value={l.id} />
                      <input type="hidden" name="q" value={q} />
                      <p className="small muted" style={{ margin: '8px 0 6px' }}>הודעה אחת ללקוח מהמספר העסקי: &quot;התקבלה הצעת מחיר&quot; עם המחיר הנמוך ({`₪${Math.min(...visible.map((b) => b.price)).toLocaleString('he-IL')}`}) וקישור לכל ההצעות. SMS אם הוואטסאפ לא עובר. כדאי ללחוץ פעם אחת, אחרי שכל המחירים בפנים.</p>
                      <ConfirmSend label="שליחת ההצעות ללקוח" question={`לשלוח ל${l.name} הודעה שההצעות מוכנות (${visible.length} הצעות)?`} />
                    </form>
                  )}
                </div>

                <div className="adm-close">
                  <div className="adm-actions" style={{ margin: 0 }}>
                  {tabOf(l) !== 'open' && <form action={setLeadState.bind(null, l.id, 'open')}><button className="btn btn-secondary adm-btn" type="submit"><RotateCcw size={14} /> החזרה לפתוחים</button></form>}
                  {tabOf(l) !== 'irrelevant' && <form action={setLeadState.bind(null, l.id, 'irrelevant')}><button className="btn btn-secondary adm-btn" type="submit"><Ban size={14} /> לא רלוונטי</button></form>}
                  {tabOf(l) !== 'closed' && <form action={setLeadState.bind(null, l.id, 'closed')}><button className="btn btn-secondary adm-btn" type="submit"><CircleCheck size={14} /> נסגר</button></form>}
                  <form action={eraseLead.bind(null, l.id)}><ConfirmButton className="btn btn-secondary adm-btn adm-erase" question={`למחוק את הליד של ${l.name} (מכרז ${ref})?\nהוא ייעלם ממסך הניהול.`}><Trash2 size={14} /> מחיקת הליד</ConfirmButton></form>
                  </div>
                  <CloseCard />
                </div>
              </div>
            </details>
          );
        })}
      </div>
    </AdminShell>
  );
}
