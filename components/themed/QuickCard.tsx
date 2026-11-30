'use client';
import { ArrowLeft } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Entry, funnelParams, getAttribution, setEntry, track, trackStep } from '@/lib/client';
import type { Address } from '@/lib/validate';
import { DEFAULT_LOCALE, lp, t, type Locale } from '@/lib/i18n';
import { emptyQuickAddress, loadQuick, saveQuick, validateQuick } from '@/lib/quick';
import { QuickAddress } from '../QuickAddress';
import { floatWaUrl } from './WhatsAppFloat';
import { WhatsAppIcon } from './WhatsAppCta';

/**
 * Funnel G, step 1, inside the landing card: where they move from (one address box, floor, elevator yes / no).
 * Nothing is sent to the server here: the answers are kept in the browser (lib/quick.ts) and /g/steps asks the rest.
 */
export function QuickCard({ entry = null, locale = DEFAULT_LOCALE }: { entry?: Entry; locale?: Locale }) {
  const d = t(locale);
  const router = useRouter();
  const [from, setFrom] = useState<Address>(emptyQuickAddress);
  const [err, setErr] = useState<Partial<Record<keyof Address, string>>>({});
  const [busy, setBusy] = useState(false);
  const [warned, setWarned] = useState(false); // the "no city found" reminder was shown once for this text

  useEffect(() => {
    setEntry(entry); getAttribution(); // keep the ad click (gclid, UTMs) for this visitor
    track('landing_view', funnelParams('g', 'photo')); trackStep('g', 'photo', 0, 'landing');
    const s = loadQuick(); // came back from /g/steps: show the answer again
    if (s) setFrom(s.from);
  }, [entry]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const er = validateQuick(from, locale, warned);
    if (er.city) setWarned(true);
    setErr(er);
    if (Object.keys(er).length) {
      requestAnimationFrame(() => document.querySelector('.q-form [aria-invalid="true"], .q-form .invalid')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      return;
    }
    setBusy(true);
    const prev = loadQuick();
    saveQuick({ from, to: prev?.to || emptyQuickAddress(), step: Math.max(2, prev?.step || 2), theme: 'photo', landing: window.location.pathname });
    trackStep('g', 'photo', 1, 'from');
    router.push(lp(locale, '/g/steps') + window.location.search);
  }

  return (
    <form className="lp-card lp-form q-form" onSubmit={submit} noValidate>
      {/* No card title: it repeated the page headline, and the button must stay above the fold on phones. */}
      <h2 className="q-h">{d.quick.fromH}</h2>
      <QuickAddress value={from} onChange={(a) => { if (a.address !== from.address) setWarned(false); setFrom(a); setErr({}); }} errors={err} origin />
      <button type="submit" className="lp-btn" aria-busy={busy} disabled={busy}>
        <span>{d.quick.next}</span> <ArrowLeft size={24} strokeWidth={2.25} aria-hidden />
      </button>
      {/* Phones: WhatsApp right under "המשך" (the floating button is hidden on G phones, see landing.css). Same starter as the
          floating button, so the bot labels these chats FW. */}
      <div className="q-after">
        <p className="lp-secure"><span>{d.card.secure}</span></p>
        <a className="q-wa" href={floatWaUrl(locale)} target="_blank" rel="noopener noreferrer" aria-label={d.waFloat.aria}
          onClick={() => track('wa_cta_click', { ...funnelParams('g', 'photo'), landing_page: 'g', placement: 'g_card' })}>
          <WhatsAppIcon size={26} />
        </a>
      </div>
    </form>
  );
}
