'use client';
import { ArrowLeft } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Entry, funnelParams, getAttribution, setEntry, track, trackStep } from '@/lib/client';
import { Address, ROOMS_OPTIONS, Rooms, emptyWhen } from '@/lib/validate';
import { DEFAULT_LOCALE, lp, t, type Locale } from '@/lib/i18n';
import { emptyQuickAddress, loadQuick, saveQuick, validateQuick } from '@/lib/quick';
import { CityField, ElevatorChoice, ElevatorTypePicker, Field } from '../fields';
import { useT } from '../Locale';
import { HlTitle } from './HlTitle';

type Errs = Partial<Record<keyof Address, string>>;

/** Compact home-size tiles for the landing card (same values and tile style as RoomsPicker, shorter wording). */
function RoomsTiles({ value, onChange, error }: { value: Rooms | '' | undefined; onChange: (v: Rooms) => void; error?: string }) {
  const d = useT();
  return (
    <div className="elev-type" role="radiogroup" aria-label={d.quick.roomsQ}>
      <div className="small" style={{ marginBottom: 8, color: 'var(--color-neutral-700)' }}>{d.quick.roomsQ}</div>
      <div className={`elev-tiles rooms-tiles ${error ? 'invalid' : ''}`}>
        {ROOMS_OPTIONS.map((o) => (
          <button key={o.v} type="button" role="radio" aria-checked={value === o.v} aria-label={d.opts.rooms[o.v]?.label || o.label}
            className={`time-tile ${value === o.v ? 'on' : ''}`} onClick={() => onChange(o.v)}>
            <b>{value === o.v ? '✓ ' : ''}<bdi dir="ltr">{d.opts.rooms[o.v]?.short || o.short}</bdi></b>{o.v !== 'house' && <span>{d.opts.roomsWord}</span>}
          </button>
        ))}
      </div>
      {error && <div className="field-error" role="alert">{error}</div>}
    </div>
  );
}

/** One address: city + street, floor, elevator (yes → its size). The origin starts with the home size. */
function QuickAddress({ title, value, onChange, errors, origin = false }: { title: string; value: Address; onChange: (a: Address) => void; errors: Errs; origin?: boolean }) {
  const d = useT();
  const set = <K extends keyof Address>(k: K, v: Address[K]) => onChange({ ...value, [k]: v });
  return (
    <fieldset className="q-addr">
      <legend className="q-h">{title}</legend>
      <div className="stack">
        {origin && <RoomsTiles value={value.rooms} onChange={(v) => set('rooms', v)} error={errors.rooms} />}
        <div className="row-2">
          <CityField value={value.city} onChange={(v) => set('city', v)} error={errors.city} />
          <Field label={d.fields.street} value={value.street || ''} onChange={(v) => onChange({ ...value, street: v, address: v })} error={errors.street} autoComplete={origin ? 'address-line1' : 'off'} placeholder={d.fields.streetPh} />
        </div>
        <div className="row-2">
          <Field label={d.quick.floorQ} value={value.floor} onChange={(v) => set('floor', v)} error={errors.floor} inputMode="numeric" placeholder={d.fields.floorPh} />
          <span />
        </div>
        <ElevatorChoice value={value.elevator} onChange={(v) => onChange({ ...value, elevator: v, elevator_type: v ? value.elevator_type || '' : '' })} error={errors.elevator} />
        {value.elevator === true && <ElevatorTypePicker value={value.elevator_type} onChange={(v) => set('elevator_type', v)} error={errors.elevator_type} />}
      </div>
    </fieldset>
  );
}

/**
 * Funnel G, page 1, inside the landing card: where from and where to. Nothing is sent to the server here: the answers are kept
 * in the browser (lib/quick.ts) and /g/steps asks the date, the video and, last, name + phone.
 */
export function QuickCard({ entry = null, locale = DEFAULT_LOCALE }: { entry?: Entry; locale?: Locale }) {
  const d = t(locale);
  const router = useRouter();
  const [from, setFrom] = useState<Address>(() => emptyQuickAddress(true));
  const [to, setTo] = useState<Address>(() => emptyQuickAddress());
  const [fromErr, setFromErr] = useState<Errs>({});
  const [toErr, setToErr] = useState<Errs>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setEntry(entry); getAttribution(); // keep the ad click (gclid, UTMs) for this visitor
    track('landing_view', funnelParams('g', 'photo')); trackStep('g', 'photo', 0, 'landing');
    const s = loadQuick(); // came back from /g/steps (Back, or "edit addresses"): show the answers again
    if (s) { setFrom(s.from); setTo(s.to); }
  }, [entry]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const fe = validateQuick(from, true, locale), te = validateQuick(to, false, locale);
    setFromErr(fe); setToErr(te);
    if (Object.keys(fe).length || Object.keys(te).length) {
      requestAnimationFrame(() => document.querySelector('.q-form [aria-invalid="true"], .q-form .invalid')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      return;
    }
    setBusy(true);
    const prev = loadQuick();
    saveQuick({ from, to, when: prev?.when || emptyWhen(), priority: prev?.priority || 3, step: Math.max(2, prev?.step || 2), theme: 'photo', landing: window.location.pathname });
    trackStep('g', 'photo', 1, 'route');
    router.push(lp(locale, '/g/steps') + window.location.search);
  }

  return (
    <form className="lp-card lp-form q-form" onSubmit={submit} noValidate>
      <h2 className="lp-card-title"><HlTitle parts={d.quick.title} /></h2>
      <QuickAddress title={d.quick.fromH} value={from} onChange={(a) => { setFrom(a); setFromErr({}); }} errors={fromErr} origin />
      <QuickAddress title={d.quick.toH} value={to} onChange={(a) => { setTo(a); setToErr({}); }} errors={toErr} />
      <button type="submit" className="lp-btn" aria-busy={busy} disabled={busy}>
        <span>{d.quick.next}</span> <ArrowLeft size={24} strokeWidth={2.25} aria-hidden />
      </button>
      <p className="lp-secure"><span>{d.card.secure}</span></p>
    </form>
  );
}
