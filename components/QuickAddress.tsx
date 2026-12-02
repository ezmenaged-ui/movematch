'use client';
import { useId } from 'react';
import type { Address } from '@/lib/validate';
import { AddressBox } from './AddressBox';
import { Field } from './fields';
import { useT } from './Locale';

/** Required yes / no switch: nothing is picked until the client taps one side. */
function YesNo({ label, value, onChange, error }: { label: string; value: boolean | null; onChange: (v: boolean) => void; error?: string }) {
  const id = useId();
  const q = useT().quick;
  return (
    <div className="q-yn-wrap">
      <div className="q-yn-row">
        <span id={id} className="q-yn-label">{label}</span>
        <div className={`q-yn ${error ? 'invalid' : ''}`} role="radiogroup" aria-labelledby={id}>
          {([[true, q.yes], [false, q.no]] as const).map(([v, l]) => (
            <button key={String(v)} type="button" role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>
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
        <AddressBox label={origin ? q.addrFrom : q.addrTo} value={value} onChange={onChange}
          error={errors.address || errors.city} autoComplete={origin ? 'street-address' : 'off'} placeholder={q.addrPh} />
        <Field label={f.floor} value={value.floor} onChange={(v) => onChange({ ...value, floor: v })} error={errors.floor} inputMode="numeric" placeholder={q.floorPh} />
      </div>
      {/* No auto-advance (owner, 2 Dec 2026): the client taps "המשך" to move on, on pages 1 and 2. */}
      <YesNo label={q.elevatorQ} value={value.elevator} error={errors.elevator} onChange={(v) => onChange({ ...value, elevator: v, elevator_type: '' })} />
    </div>
  );
}
