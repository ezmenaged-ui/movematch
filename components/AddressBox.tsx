'use client';
import { useEffect, useId, useRef, useState } from 'react';
import type { Address } from '@/lib/validate';
import { detectCity } from '@/lib/addrCity';
import { loadPlaces, newToken, pickedCity, placesOn, suggest, type Suggestion } from '@/lib/googlePlaces';
import { useLocale } from './Locale';

/**
 * One free-text address box (street, number and city), with Google's address suggestions when
 * NEXT_PUBLIC_GOOGLE_MAPS_KEY is set (lib/googlePlaces.ts). Used by every funnel with addresses (B, C, D, E, G).
 *
 * What it writes on the Address: `address` = `street` = the text, `number` = '' (lib/sanitize.ts rebuilds `address` from
 * street + number), and `city` = the city for routing: Google's city of a picked suggestion, else the city found in the
 * text (lib/addrCity.ts), else `fallbackCity` (the "from" city asked on the landing page), else ''.
 */
export function AddressBox({ label, value, onChange, error, placeholder, autoComplete = 'off', fallbackCity = '' }: {
  label: string; value: Address; onChange: (a: Address) => void; error?: string; placeholder?: string;
  autoComplete?: string; fallbackCity?: string;
}) {
  const id = useId();
  const lang = useLocale() === 'en' ? 'en' : 'he';
  const text = value.address || '';
  const [list, setList] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  const lib = useRef<any>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  const token = useRef<any>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);
  const latest = useRef(value);
  latest.current = value;
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const write = (t: string, city: string) => onChange({ ...latest.current, address: t, street: t, number: '', city });
  const cityFor = (t: string) => {
    const prev = latest.current.city;
    return detectCity(t) || (prev && t.includes(prev) ? prev : '') || fallbackCity || '';
  };

  const start = () => {
    if (!placesOn() || lib.current) return;
    loadPlaces(lang).then((l) => { lib.current = l; if (l && !token.current) token.current = newToken(l); });
  };

  const ask = (t: string) => {
    if (timer.current) clearTimeout(timer.current);
    if (!placesOn() || t.trim().length < 3) { setList([]); return; }
    timer.current = setTimeout(async () => {
      const l = lib.current || (lib.current = await loadPlaces(lang));
      if (!l) return;
      if (!token.current) token.current = newToken(l);
      const n = ++seq.current;
      try {
        const r = await suggest(l, t, token.current, lang);
        if (n === seq.current) { setList(r); setHi(-1); }
      } catch { if (n === seq.current) setList([]); }
    }, 300);
  };

  const pick = async (s: Suggestion) => {
    setOpen(false); setList([]); setHi(-1);
    if (timer.current) clearTimeout(timer.current);
    seq.current++;
    write(s.text, cityFor(s.text));
    const g = await pickedCity(lib.current, s, lang);
    token.current = newToken(lib.current); // the pick ends Google's session; the next search starts a new one
    if (g && (latest.current.address || '') === s.text) write(s.text, detectCity(g) || g);
  };

  const show = open && list.length > 0;
  return (
    <div className="field city-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id} className="input" type="text" autoComplete={placesOn() ? 'off' : autoComplete} placeholder={placeholder} value={text}
        onChange={(e) => { const t = e.target.value; write(t, cityFor(t)); setOpen(true); ask(t); }}
        onFocus={() => { start(); setOpen(true); }} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (!show) return;
          if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(list.length - 1, h + 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
          else if (e.key === 'Enter' && hi >= 0) { e.preventDefault(); pick(list[hi]); }
          else if (e.key === 'Escape') setOpen(false);
        }}
        role="combobox" aria-expanded={show} aria-controls={id + '-l'} aria-autocomplete="list"
        aria-invalid={error ? 'true' : undefined} aria-describedby={error ? id + '-e' : undefined}
      />
      {show && (
        <ul className="city-list addr-list" id={id + '-l'} role="listbox">
          {list.map((s, i) => (
            <li key={s.id} role="option" aria-selected={i === hi}>
              <button type="button" className={i === hi ? 'hi' : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s)}>
                <b>{s.main}</b>{s.rest && <span className="addr-rest"> {s.rest}</span>}
              </button>
            </li>
          ))}
          {/* Google's terms: suggestions shown without a map must carry Google's attribution. */}
          <li className="addr-attr" aria-hidden="true" dir="ltr">Google Maps</li>
        </ul>
      )}
      {error && <div className="field-error" id={id + '-e'} role="alert">{error}</div>}
    </div>
  );
}
