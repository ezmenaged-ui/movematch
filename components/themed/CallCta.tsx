'use client';
import { Phone } from 'lucide-react';
import { funnelParams, track } from '@/lib/client';
import { t, type Locale } from '@/lib/i18n';

/**
 * Funnel J (/j/photo, owner 8 Dec 2026): the page's main action is a phone call. A big green "call us now" button sits at the
 * top of the lead card, above the form, the WhatsApp icon and everything else; the form stays below it for visitors who would
 * rather be called back. The number is not shown on the page (it is the owner's own phone, lib/callPhone.ts): it is only in
 * the tel: link. A tap is tracked as `call_click` (GA4 / GTM; mark it as a Google Ads conversion if wanted). It is not a lead.
 */
export function CallCta({ phone, funnel, locale }: { phone: string; funnel: string; locale: Locale }) {
  const d = t(locale).callCta;
  return (
    <div className="lp-call">
      <a className="lp-call-btn" href={`tel:${phone}`} aria-label={d.aria}
        onClick={() => track('call_click', { ...funnelParams(funnel, 'photo'), placement: 'card' })}>
        <Phone size={26} strokeWidth={2.25} aria-hidden /> <span>{d.button}</span>
      </a>
      <p className="lp-call-sub">{d.sub}</p>
      <p className="lp-call-or"><span>{d.or}</span></p>
    </div>
  );
}
