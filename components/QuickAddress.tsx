'use client';
import type { Address } from '@/lib/validate';
import { CityField, ElevatorChoice, Field } from './fields';
import { useT } from './Locale';

/** Funnel G: one address = city + street, floor, elevator or stairs. Used on the landing card (from) and on step 2 (to). */
export function QuickAddress({ value, onChange, errors, origin = false }: {
  value: Address; onChange: (a: Address) => void; errors: Partial<Record<keyof Address, string>>; origin?: boolean;
}) {
  const d = useT();
  return (
    <div className="stack">
      <div className="row-2">
        <CityField value={value.city} onChange={(v) => onChange({ ...value, city: v })} error={errors.city} />
        <Field label={d.fields.street} value={value.street || ''} onChange={(v) => onChange({ ...value, street: v, address: v })} error={errors.street} autoComplete={origin ? 'address-line1' : 'off'} placeholder={d.fields.streetPh} />
      </div>
      <div className="row-2">
        <Field label={d.quick.floorQ} value={value.floor} onChange={(v) => onChange({ ...value, floor: v })} error={errors.floor} inputMode="numeric" placeholder={d.fields.floorPh} />
        <span />
      </div>
      <ElevatorChoice value={value.elevator} onChange={(v) => onChange({ ...value, elevator: v, elevator_type: '' })} error={errors.elevator} />
    </div>
  );
}
