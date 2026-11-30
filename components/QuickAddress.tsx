'use client';
import { useId } from 'react';
import type { Address } from '@/lib/validate';
import { Field } from './fields';
import { useT } from './Locale';

/** Required yes / no switch: nothing is picked until the client taps one side. */
function YesNo({ label, value, onChange, error }: { label: string; value: boolean | null; onChange: (v: boolean, el: HTMLElement) => void; error?: string }) {
  const id = useId();
  const q = useT().quick;
  return (
    <div className="q-yn-wrap">
      <div className="q-yn-row">
        <span id={id} className="q-yn-label">{label}</span>
        <div className={`q-yn ${error ? 'invalid' : ''}`} role="radiogroup" aria-labelledby={id}>
          {([[true, q.yes], [false, q.no]] as const).map(([v, l]) => (
            <button key={String(v)} type="button" role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={(e) => onChange(v, e.currentTarget)}>{l}</button>
          ))}
        </div>
      </div>
      {error && <div className="field-error" role="alert">{error}</div>}
    </div>
  );
}

/**
 * Funnel G: one address = a free-text address box (street, number, city) with the floor beside it, then elevator yes / no.
 * The city is picked out of the text when the lead is saved (lib/quick.ts → quickAddr). Used for "from" and "to".
 */
export function QuickAddress({ value, onChange, errors, origin = false }: {
  value: Address; onChange: (a: Address) => void; errors: Partial<Record<keyof Address, string>>; origin?: boolean;
}) {
  const q = useT().quick, f = useT().fields;
  return (
    <div className="stack">
      <div className="q-addr-row">
        <Field label={origin ? q.addrFrom : q.addrTo} value={value.address || ''} onChange={(v) => onChange({ ...value, address: v, street: v })}
          error={errors.address || errors.city} autoComplete={origin ? 'street-address' : 'off'} placeholder={q.addrPh} />
        <Field label={f.floor} value={value.floor} onChange={(v) => onChange({ ...value, floor: v })} error={errors.floor} inputMode="numeric" placeholder={q.floorPh} />
      </div>
      <YesNo label={q.elevatorQ} value={value.elevator} error={errors.elevator} onChange={(v, el) => {
        onChange({ ...value, elevator: v, elevator_type: '' });
        // Address and floor already filled: the elevator answer is the last one, so move on by itself (after a short pause,
        // so the choice is seen). The form's own checks still run (e.g. the "no city found" reminder stops it).
        const form = el.closest('form');
        if ((value.address || '').trim() && value.floor.trim() && form) setTimeout(() => form.requestSubmit(), 350);
      }} />
    </div>
  );
}
