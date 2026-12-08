import { Award, Eye, Globe, ShieldCheck, Star, Timer, UserRound } from 'lucide-react';
import type { Funnel } from '@/lib/handoff';
import type { Theme } from '../CallbackForm';
import { LeadCard } from './LeadCard';
import { QuickCard } from './QuickCard';
import type { QuickFunnel } from '@/lib/quick';
import { isConciergeFunnel } from '@/lib/validate';
import { Logo, Swoosh } from './Logo';
import { HlTitle } from './HlTitle';
import '../../app/landing.css';
import { LEGAL } from '@/lib/legal';
import type { Entry } from '@/lib/client';
import { QaBanner } from '../QaBanner';
import { DEFAULT_LOCALE, lp, t, type Locale } from '@/lib/i18n';
import { WhatsAppFloat } from './WhatsAppFloat';
import { FootLinks } from './FootLinks';
import { MoversSection } from './MoversSection';
import type { PublicMover } from '@/lib/publicMovers';

/**
 * Funnel H (concierge): one section "we're not a moving company, so how does it work?" in three steps, then the movers we
 * check with (owner, 5 Dec 2026). Same building blocks and styles as the sections below (`.lp-sec`, `.lp-steps`).
 */
function ConciergeSections({ locale }: { locale: Locale }) {
  const c = t(locale).concierge;
  return (
    <section className="lp-sec lp-sec-alt" id="how">
      <div className="lp-wrap">
        <h2>{c.how.title}</h2>
        <ol className="lp-steps">
          {c.how.steps.map(([h, b], i) => <li key={h}><span className="lp-num">{i + 1}</span><h3>{h}</h3><p>{b}</p></li>)}
        </ol>
        <a href="#top" className="lp-btn lp-btn-inline">{c.how.cta}</a>
      </div>
    </section>
  );
}

/**
 * movers: funnel G only: the "our movers" cards replace the "how it works" and "why" sections (owner, 2 Dec 2026).
 * concierge: funnel H: its own sections first, then the same mover cards worded "the movers we check with".
 */
function Below({ locale, movers, concierge = false }: { locale: Locale; movers?: PublicMover[]; concierge?: boolean }) {
  const d = t(locale);
  return (
    <>
      {concierge && <ConciergeSections locale={locale} />}
      {movers ? (movers.length > 0 && <MoversSection movers={movers} locale={locale} concierge={concierge} />) : <>
      <section className="lp-sec" id="how">
        <div className="lp-wrap">
          <h2>{d.how.title}</h2>
          <ol className="lp-steps">
            {d.how.steps.map(([h, b], i) => <li key={h}><span className="lp-num">{i + 1}</span><h3>{h}</h3><p>{b}</p></li>)}
          </ol>
        </div>
      </section>
      <section className="lp-sec lp-sec-alt" id="why">
        <div className="lp-wrap">
          <h2>{d.why.title}</h2>
          <ul className="lp-steps">
            {d.why.items.map(([h, b]) => <li key={h}><ShieldCheck className="lp-why-ico" size={28} strokeWidth={1.5} aria-hidden /><h3>{h}</h3><p>{b}</p></li>)}
          </ul>
          <a href="#top" className="lp-btn lp-btn-inline">{d.why.cta}</a>
        </div>
      </section>
      </>}
      <footer className="lp-foot">
        <div className="lp-wrap">
          <span>© {new Date().getFullYear()} <span translate="no">MoveMatch</span> · {locale === 'en' ? LEGAL.entityShortEn : LEGAL.entityShort}, {d.footer.companyId} {LEGAL.companyId}</span>
          <span>{concierge ? d.concierge.footerNote : d.footer.note}</span>
          <FootLinks locale={locale} />
        </div>
      </footer>
    </>
  );
}

/**
 * The same page in the other language, for the language switch. English exists for the homepage, D and E (photo design)
 * and /f; the other Hebrew funnels (A, B, C and the art designs of D and E) switch to the English homepage.
 */
export function altPath(locale: Locale, funnel: Funnel, entry: Entry, whatsapp: boolean) {
  const page = entry === 'home' ? '/' : whatsapp ? '/f' : funnel === 'd' || funnel === 'e' ? `/${funnel}/photo` : '/';
  return locale === 'en' ? page : lp('en', page);
}

/** Link to the other language, at the top of the landing page. */
function LangSwitch({ href, locale }: { href: string; locale: Locale }) {
  const l = t(locale).lang;
  return <a className="lp-lang" href={href} hrefLang={l.switchLang} lang={l.switchLang} aria-label={l.switchAria}><Globe size={16} strokeWidth={1.75} aria-hidden /> {l.switchLabel}</a>;
}

type P = { funnel: Funnel; entry: Entry; whatsapp: boolean; locale: Locale; alt: string | null; movers?: PublicMover[]; callPhone?: string };

/**
 * Funnel G's header photo (owner, 1 Dec 2026: also D, E and /f): on phones a short photo strip (public/hero-g-mobile.webp)
 * with the card right under it; on desktop G's own photo with the real skyline (public/hero-g-desktop.webp). Hebrew photo
 * pages only; the homepage (D on /, entry 'home') and the English pages keep the original photo. Styles: `.g-look` in landing.css.
 */
export const gLook = (funnel: Funnel, entry: Entry, locale: Locale) =>
  funnel === 'g' || isConciergeFunnel(funnel) || ((funnel === 'd' || funnel === 'e') && locale === 'he' && entry !== 'home');

function ArtLanding({ funnel, entry, whatsapp, locale, alt }: P) {
  const d = t(locale);
  return (
    <div className={`lp lp-art${whatsapp ? ' lp-has-wa' : ''}`} id="top">
      <section className="lp-hero">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="art-leaves" src="/art-leaves.webp" alt="" width={320} height={280} aria-hidden />
        {alt && <LangSwitch href={alt} locale={locale} />}
        <div className="lp-wrap art-center">
          <Logo href={lp(locale, '/')} />
          <h1><HlTitle parts={d.hero.art} /></h1>
          <p className="lp-sub">{d.hero.subArt}</p>
          <LeadCard funnel={funnel} theme="art" entry={entry} whatsapp={whatsapp} locale={locale} />
        </div>
        <div className="art-scene" aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="art-movers" src="/art-movers.webp" alt="" width={480} height={611} fetchPriority="high" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="art-building" src="/art-building.webp" alt="" width={477} height={621} />
        </div>
      </section>
      <Below locale={locale} />
    </div>
  );
}

function Points({ mobile = false, locale, concierge = false }: { mobile?: boolean; locale: Locale; concierge?: boolean }) {
  const d = t(locale);
  const h = concierge ? d.concierge.hero : d.hero;
  return (
    <ul className={`ph-points ${mobile ? 'ph-mobile-points' : ''}`}>
      <li>{concierge ? <UserRound size={34} strokeWidth={1.3} aria-hidden /> : <Timer size={34} strokeWidth={1.3} aria-hidden />}<span>{h.pointFast[0]}<br />{h.pointFast[1]}</span></li>
      <li>{concierge ? <Eye size={34} strokeWidth={1.3} aria-hidden /> : <Award size={34} strokeWidth={1.3} aria-hidden />}<span>{h.pointRated[0]}<br />{h.pointRated[1]}</span></li>
    </ul>
  );
}

function PhotoLanding({ funnel, entry, whatsapp, locale, alt, movers, callPhone }: P) {
  const d = t(locale);
  const ch = isConciergeFunnel(funnel); // funnels H, I, J (concierge): G's page with H's words
  const h = d.hero.photo;
  const g = gLook(funnel, entry, locale);
  return (
    <div className={`lp lp-photo${whatsapp ? ' lp-has-wa' : ''}`} id="top">
      <section className={`lp-hero${g ? ' g-look' : ''}${ch ? ' h-look' : ''}`}>
        <div className="ph-media">
          <picture>
            {/* G's desktop photo (G, D, E, /f): the owner's edit with a real skyline (phones use a background strip, see landing.css). */}
            <source media="(min-width: 1180px)" srcSet={g ? '/hero-g-desktop.webp 1782w' : '/hero-real-800.webp 836w, /hero-real-1600.webp 1672w'} sizes="100vw" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/hero-real-mobile.webp" width={392} height={628} alt={d.hero.heroAlt} fetchPriority="high" />
          </picture>
        </div>
        <div className="lp-wrap ph-top">
          <Logo href={lp(locale, '/')} />
          {alt && <LangSwitch href={alt} locale={locale} />}
        </div>
        <div className="lp-wrap ph-grid">
          <div className="ph-copy">
            {ch ? (
              /* H: "אנחנו לא חברת הובלות!" with a red underline under "לא", then a smaller second line. */
              <h1 className="h-h1"><span>{d.concierge.hero.photo.before}</span><span className="lp-hl h-red">{d.concierge.hero.photo.hl}<Swoosh red /></span><span>{d.concierge.hero.photo.after}</span><span className="h-h1-2">{d.concierge.hero.photo.line2}</span></h1>
            ) : (
              <h1><span className="ph-br">{h.before}</span><span className="lp-hl">{h.hl}<Swoosh /></span>{h.after && <span>{h.after}</span>}</h1>
            )}
            <p className="lp-sub">{ch ? d.concierge.hero.sub : d.hero.subPhoto}</p>
            <Points locale={locale} concierge={ch} />
          </div>
          <div className="ph-card">{funnel === 'g' || isConciergeFunnel(funnel)
            ? <QuickCard entry={entry} locale={locale} funnel={funnel as QuickFunnel} callPhone={callPhone} /> /* G, H, I, J: page 1 (from) is the card itself */
            : <LeadCard funnel={funnel} theme="photo" entry={entry} whatsapp={whatsapp} locale={locale} />}</div>
          <Points mobile locale={locale} concierge={ch} />
        </div>
      </section>
      <div className="ph-proof">
        <div className="lp-wrap">
          {/* With the movers section (G), the faces lead to it: visitors tapped them to check the movers are real. */}
          {movers?.length ? (
            <a className="ph-proof-item ph-proof-link" href="#movers">
              {/* H: no movers' faces (owner, 5 Dec 2026). */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {!ch && <img src="/movers-faces.webp" alt="" width={300} height={176} aria-hidden />}
              <span>{ch ? d.concierge.hero.proofReal : d.hero.proofReal}</span>
            </a>
          ) : (
            <span className="ph-proof-item">
              {/* H: no movers' faces (owner, 5 Dec 2026). */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {!ch && <img src="/movers-faces.webp" alt="" width={300} height={176} aria-hidden />}
              <span>{ch ? d.concierge.hero.proofReal : d.hero.proofReal}</span>
            </span>
          )}
          <span className="ph-proof-sep" aria-hidden />
          <span className="ph-proof-item">
            <span className="ph-stars" aria-hidden>{[0, 1, 2, 3, 4].map((i) => <Star key={i} size={18} fill="currentColor" strokeWidth={0} />)}</span>
            <span>{ch ? d.concierge.hero.proofRated : d.hero.proofRated}</span>
          </span>
        </div>
      </div>
      <Below locale={locale} movers={movers} concierge={ch} />
    </div>
  );
}

/**
 * entry: 'home' on the homepage (owner's test area: leads are not sent to movers, see lib/qa.ts),
 * 'qa' on the /qa test area (nothing is sent; a banner says so), nothing on the live funnels.
 * whatsapp: the /f landing (funnel E's page with a WhatsApp option in the lead card, see components/themed/WhatsAppCta.tsx).
 * locale: the page language (lib/i18n). Every landing except /qa also gets the floating WhatsApp button (WhatsAppFloat.tsx).
 * movers: funnel G (photo): the public movers (lib/publicMovers.ts), shown as cards under the hero instead of "how it works".
 * callPhone: funnel J: the number the "call us" button dials (never shown as text on the page, see components/themed/CallCta.tsx).
 */
export function ThemedLanding({ funnel, theme, entry = null, whatsapp = false, locale = DEFAULT_LOCALE, movers, callPhone }: { funnel: Funnel; theme: Theme; entry?: Entry; whatsapp?: boolean; locale?: Locale; movers?: PublicMover[]; callPhone?: string }) {
  const alt = entry === 'qa' ? null : altPath(locale, funnel, entry, whatsapp);
  return (
    <main>
      {entry === 'qa' && <QaBanner always />}
      {theme === 'art'
        ? <ArtLanding funnel={funnel} entry={entry} whatsapp={whatsapp} locale={locale} alt={alt} />
        : <PhotoLanding funnel={funnel} entry={entry} whatsapp={whatsapp} locale={locale} alt={alt} movers={movers} callPhone={callPhone} />}
      {entry !== 'qa' && <WhatsAppFloat funnel={funnel} theme={theme} landing={whatsapp ? 'f' : entry === 'home' ? 'home' : funnel} locale={locale} />}
    </main>
  );
}
