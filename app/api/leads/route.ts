import { NextRequest, NextResponse, after } from 'next/server';
import { db, LeadRow, phoneRecent } from '@/lib/db';
import { notifyLead } from '@/lib/notify';
import { hasTemplate, sendWhatsApp, trySendSms, trySendWhatsApp, waEnabled } from '@/lib/whatsapp';
import { alertWithSmsBackup } from '@/lib/automations';
import { conciergeAlertSms, operatorAlertSms } from '@/lib/alertSms';
import { homeLeadsLive, isQaEntry, isTestLead } from '@/lib/qa';
import { siteUrl } from '@/lib/notify';
import { cleanLeadInput } from '@/lib/sanitize';
import { isConcierge, isValidName, isValidPhone } from '@/lib/validate';
import { tenderOpenedSms } from '@/lib/clientSms';


/**
 * "Tender opened" to the client: WhatsApp first (cheaper, richer). If WhatsApp can't be used or Twilio refuses it,
 * SMS right away; if WhatsApp later reports it couldn't deliver (e.g. no WhatsApp on that number),
 * /api/twilio/status sends the SMS then.
 */
async function sendTenderOpened(l: LeadRow) {
  if (isQaEntry(l)) return; // /qa test area: no WhatsApp or SMS to anyone
  // v2 (Utility, link written in the template) once approved; until then the original template, if configured.
  const v2 = hasTemplate('client_tender_opened_v2');
  if (waEnabled() && (v2 || hasTemplate('client_tender_opened')) && !isTestLead(l)) { // test leads: SMS only
    try {
      const first = l.name.trim().split(/\s+/)[0];
      const cb = { statusCallback: `${siteUrl()}/api/twilio/status?lead=${l.id}&kind=tender_open` };
      if (v2) await sendWhatsApp(l.phone, 'client_tender_opened_v2', [first, l.tender_no, l.client_code], cb);
      else await sendWhatsApp(l.phone, 'client_tender_opened', [first, l.tender_no, `${siteUrl()}/t/${l.client_code}`], cb);
      return;
    } catch (e) { console.error('[whatsapp:tender-open] falling back to SMS', e); }
  }
  await trySendSms('tender-open', l.phone, tenderOpenedSms(l));
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'bad json' }, { status: 400 }); }
  if (body.website) { // honeypot: logged, so a real client caught by browser autofill can be spotted
    console.warn(`[honeypot] lead dropped: variant=${String(body.variant)} path=${String(body.landing_path || '')} ua=${(req.headers.get('user-agent') || '').slice(0, 120)}`);
    return NextResponse.json({ id: 'ok', token: 'ok' });
  }
  const variant = body.variant;
  if (variant !== 'a' && variant !== 'wizard' && variant !== 'form' && variant !== 'items' && variant !== 'choice' && variant !== 'quick' && !isConcierge(variant as string)) return NextResponse.json({ error: 'variant' }, { status: 400 });
  const p = cleanLeadInput(body);
  if (!isValidName(String(p.name || '')) || !isValidPhone(String(p.phone || ''))) {
    return NextResponse.json({ error: 'invalid' }, { status: 422 });
  }
  p.variant = variant;
  // Where the lead came in: 'home' (homepage, held from movers until HOME_LEADS_LIVE=1), 'qa' (/qa test area), else a live funnel.
  if (body.entry === 'qa' || (body.entry === 'home' && !homeLeadsLive())) p.entry = body.entry;
  // Funnels H, I and J (concierge): never for movers. Stored like a held homepage lead, so real movers don't see it in their panel
  // (migration 023); the operator calls the client and can still send it to movers by hand from /admin.
  if (isConcierge(variant as string) && p.entry !== 'qa') p.entry = 'home';
  p.user_agent = (req.headers.get('user-agent') || '').slice(0, 400);

  const { data, error } = await db().rpc('mm_create_lead', { p });
  const recent = phoneRecent(error);
  if (recent) return NextResponse.json({ error: 'phone_recent', until: recent.until }, { status: 409 });
  if (error || !data) { console.error('create lead', error); return NextResponse.json({ error: 'db' }, { status: 500 }); }
  const { id, token } = data as { id: string; token: string };

  after(async () => {
    const { data: row } = await db().rpc('mm_update_lead', { p_id: id, p_token: token, p: {} });
    if (!row) return;
    const l = row as LeadRow;
    // Every new lead: SMS the client their tender link, email the operator.
    // Funnel A is already complete here, so also WhatsApp the operator. Only A: funnel G creates the lead and completes it
    // a moment later, and that completion (PATCH → onLeadComplete) already alerts the operator; checking the status here
    // could catch G's completion first and send a second, wrongly worded alert.
    if (isConcierge(l.variant)) {
      // Funnels H, I and J, the moment name and phone are saved: the operator gets an SMS (not WhatsApp) + email, and the client the usual
      // "request received" message with their tender page link (where the offers will appear). Nothing to movers.
      // /qa leads: email only (silent); QA test leads: SMS only, to the client (the test phone) and to the operator.
      await Promise.all([
        !isQaEntry(l) && trySendSms('op-concierge', process.env.OPERATOR_WHATSAPP || '', conciergeAlertSms(l, siteUrl())),
        l.client_code && sendTenderOpened(l),
        notifyLead('new', l),
      ]);
      return;
    }
    await Promise.all([
      l.client_code && sendTenderOpened(l),
      notifyLead('new', l),
      l.variant === 'a' && l.status === 'complete' && alertWithSmsBackup('op-lead', process.env.OPERATOR_WHATSAPP || '', 'op_lead', [
        l.name, l.phone, l.city || '?', 'לא צוין', '0', '0 (משפך A, להתקשר ללקוח)', `${siteUrl()}/admin`,
      ], { kind: 'op_lead', lead: l.id }, operatorAlertSms(l, siteUrl()), { test: isTestLead(l), silent: isQaEntry(l) }),
    ]);
  });
  return NextResponse.json({ id, token });
}
