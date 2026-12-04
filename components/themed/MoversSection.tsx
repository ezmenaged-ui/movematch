import { ArrowLeft } from 'lucide-react';
import type { PublicMover } from '@/lib/publicMovers';
import { t, type Locale } from '@/lib/i18n';
import { MoverLogo } from '../MoverLogo';
import { MoverRatings } from '../MoverRatings';

/**
 * Funnel G, under the landing card (owner, 2 Dec 2026): "these are our movers": logo, name, ratings and a line about each,
 * instead of the "how it works" and "why rated movers" boxes. Visitors tapped the movers' faces to check they are real;
 * each card now opens the mover's public profile (/our-movers/<slug>) in a new tab, so what they typed in the card stays.
 * Same movers and order as /our-movers (mm_public_movers).
 */
export function MoversSection({ movers, locale, concierge = false }: { movers: PublicMover[]; locale: Locale; concierge?: boolean }) {
  const q = concierge ? { ...t(locale).quick, ...t(locale).concierge.quick } : t(locale).quick; // funnel H: "the movers we check with"
  return (
    <section className="lp-sec g-mv" id="movers">
      <div className="lp-wrap">
        <h2>{q.moversH}</h2>
        <p className="g-mv-sub">{q.moversSub}</p>
        <ul className="g-mv-grid">
          {movers.map((m) => {
            const years = m.profile.years || 0;
            return (
              <li key={m.id} className="g-mv-card">
                <div className="g-mv-head">
                  <MoverLogo id={m.id} hasLogo={m.has_logo} name={m.company_name} size={64} />
                  <div className="g-mv-id">
                    <h3><a href={`/our-movers/${m.slug}`} target="_blank" rel="noopener">{m.company_name}</a></h3>
                    {years > 0 && <span className="g-mv-years">{q.moversYears(years)}</span>}
                  </div>
                </div>
                <MoverRatings o={m} compact extra={m.profile.extra_ratings} locale={locale} />
                {m.profile.tagline && <p className="g-mv-tag">{m.profile.tagline}</p>}
                <span className="g-mv-more" aria-hidden>{q.moversProfile} ←</span>
              </li>
            );
          })}
        </ul>
        <a href="#top" className="lp-btn lp-btn-inline"><span>{q.moversCta}</span> <ArrowLeft size={22} strokeWidth={2.25} aria-hidden /></a>
        <p className="g-mv-all"><a href="/our-movers" target="_blank" rel="noopener">{q.moversAll}</a></p>
      </div>
    </section>
  );
}
