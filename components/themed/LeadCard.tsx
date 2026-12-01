'use client';
import { LegalNote } from '../LegalNote';
import { ArrowLeft, ChevronDown, ChevronLeft, CircleCheck, Coins, Lock, MapPin, Phone, Tag, Timer, User } from 'lucide-react';
import React, { useEffect, useId } from 'react';
import type { Funnel } from '@/lib/handoff';
import { Entry, funnelParams, getAttribution, setEntry, track, trackStep } from '@/lib/client';
import { CityDatalist } from '../fields';
import { Theme, useCallbackLead } from '../CallbackForm';
import { Spinner } from '../ui';
import { ROOMS_OPTIONS } from '@/lib/validate';
import { DEFAULT_LOCALE, t, type Locale } from '@/lib/i18n';
import { HlTitle } from './HlTitle';
import { WhatsAppCta, WhatsAppIcon } from './WhatsAppCta';
import { floatWaUrl } from './WhatsAppFloat';

type FP = {
  icon: React.ReactNode; label: string; value: string; onChange: (v: string) => void; error?: string;
  type?: string; inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode']; autoComplete?: string; name: string;
  list?: string; dir?: string; chevron?: boolean;
};

function IconField({ icon, label, value, onChange, error, type = 'text', inputMode, autoComplete, name, list, dir, chevron }: FP) {
  const id = useId();
  return (
    <div className="lp-field">
      <label htmlFor={id} className="visually-hidden">{label}</label>
      <div className={`lp-input ${error ? 'invalid' : ''}`}>
        <span className="lp-ico" aria-hidden>{icon}</span>
        <input id={id} name={name} type={type} inputMode={inputMode} autoComplete={autoComplete} placeholder={label}
          value={value} onChange={(e) => onChange(e.target.value)} list={list} dir={dir}
          aria-invalid={error ? 'true' : undefined} aria-describedby={error ? id + '-e' : undefined} />
        {chevron && <ChevronDown className="lp-chev" size={20} strokeWidth={1.75} aria-hidden />}
      </div>
      {error && <div className="lp-err" id={id + '-e'} role="alert">{error}</div>}
    </div>
  );
}

/**
 * The quote-request card used by both themes. Same lead logic as the original first step.
 * whatsapp: the /f landing adds a WhatsApp option between the heading and the fields; the form itself is unchanged.
 */
export function LeadCard({ funnel, theme, entry = null, whatsapp = false, locale = DEFAULT_LOCALE }: { funnel: Funnel; theme: Theme; entry?: Entry; whatsapp?: boolean; locale?: Locale }) {
  const d = t(locale).card;
  // D, E and /f with G's header photo (ThemedLanding → gLook): "המשך", and on phones WhatsApp sits in the card like G.
  const gLook = (funnel === 'd' || funnel === 'e') && locale === 'he' && entry !== 'home';
  const { v, set, rooms, setRooms, err, busy, done, fail, hp, setHp, submit } = useCallbackLead(funnel, theme, '.lp-form');

  useEffect(() => { setEntry(entry); getAttribution(); /* keep the ad click (gclid, UTMs) for this visitor */ track('landing_view', funnelParams(funnel, theme)); trackStep(funnel, theme, 0, 'landing'); }, [funnel, theme, entry]);

  if (done) {
    return (
      <div className="lp-card lp-done" role="status">
        <CircleCheck size={44} strokeWidth={1.5} aria-hidden />
        <h2>{d.doneTitle}</h2>
        <p>{d.doneBody}</p>
      </div>
    );
  }

  const art = theme === 'art';
  return (
    <form className="lp-card lp-form" onSubmit={submit} noValidate>
      <h2 className="lp-card-title">
        <HlTitle parts={art ? d.titleArt : d.titlePhoto} />
      </h2>
      {whatsapp && <WhatsAppCta funnel={funnel} theme={theme} locale={locale} />}
      <CityDatalist />
      <div className="lp-fields">
        <IconField icon={<User size={22} strokeWidth={1.5} />} label={d.name} name="name" autoComplete="name" value={v.name} onChange={set('name')} error={err.name} />
        <IconField icon={<Phone size={21} strokeWidth={1.5} />} label={d.phone} name="phone" type="tel" inputMode="tel" autoComplete="tel" value={v.phone} onChange={set('phone')} error={err.phone} />
        <IconField icon={<MapPin size={22} strokeWidth={1.5} />} label={d.city} name="city" list="il-cities" autoComplete="address-level2" value={v.city} onChange={set('city')} error={err.city} chevron />
        {funnel === 'a' && ( // A has no origin step: optional home size here (B–E ask it, required, on their origin step)
          <div className="lp-rooms" role="radiogroup" aria-label={d.roomsAria}>
            <div className="lp-rooms-q"><span>{d.roomsQ}</span> <span>{d.roomsHint}</span></div>
            <div className="lp-rooms-chips">
              {ROOMS_OPTIONS.map((o) => (
                <button key={o.v} type="button" role="radio" aria-checked={rooms === o.v} aria-label={o.label}
                  className={rooms === o.v ? 'on' : ''} onClick={() => setRooms(rooms === o.v ? '' : o.v)}><bdi dir="ltr">{o.short}</bdi></button>
              ))}
            </div>
          </div>
        )}
      </div>
      <input className="visually-hidden" tabIndex={-1} autoComplete="off" aria-hidden name="website" value={hp} onChange={(e) => setHp(e.target.value)} />
      <button type="submit" className="lp-btn" aria-busy={busy} disabled={busy}>
        {busy && <Spinner />}
        {/* D, E and /f (Hebrew photo pages, not the homepage): "המשך" since 1 Dec 2026, like G. */}
        {art ? <><span>{d.submitArt}</span> <ChevronLeft size={24} strokeWidth={2.5} aria-hidden /></> : <><span>{gLook ? d.next : d.submitPhoto}</span> <ArrowLeft size={24} strokeWidth={2.25} aria-hidden /></>}
      </button>
      <LegalNote className="lp-legal" locale={locale} />
      {fail && <div className="lp-err" role="alert" style={{ textAlign: 'center' }}>{fail}</div>}
      {art ? (
        <ul className="lp-perks">
          <li><Tag size={30} strokeWidth={1.4} aria-hidden /><span>{d.perks[0]}</span></li>
          <li><Timer size={30} strokeWidth={1.4} aria-hidden /><span>{d.perks[1]}</span></li>
          <li><Coins size={30} strokeWidth={1.4} aria-hidden /><span>{d.perks[2]}</span></li>
        </ul>
      ) : (
        gLook && !whatsapp ? (
          /* Phones: WhatsApp right under the button, as on G (the floating button is hidden there, see landing.css → .g-look).
             /f already has its WhatsApp block at the top of the card. Same starter as the floating button (chats labelled FW). */
          <div className="q-after">
            <p className="lp-secure"><Lock size={16} strokeWidth={1.75} aria-hidden /> <span>{d.secure}</span></p>
            <a className="q-wa" href={floatWaUrl(locale)} target="_blank" rel="noopener noreferrer" aria-label={t(locale).waFloat.aria}
              onClick={() => track('wa_cta_click', { ...funnelParams(funnel, theme), landing_page: funnel, placement: 'card' })}>
              <WhatsAppIcon size={32} />
            </a>
          </div>
        ) : <p className="lp-secure"><Lock size={16} strokeWidth={1.75} aria-hidden /> <span>{d.secure}</span></p>
      )}
    </form>
  );
}
