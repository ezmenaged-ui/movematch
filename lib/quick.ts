'use client';
import { t, type Locale } from './i18n';
import { type Address, emptyAddress } from './validate';
import type { FlowTheme } from './handoff';

/**
 * Funnel G ("quick", variant 'quick'): four short steps, name + phone last.
 *   1 (landing card, /g/photo): from: city, street, floor, elevator or stairs only.
 *   2 to: the same four questions · 3 rooms in the current home (a dropdown) · 4 name + phone → 5 done.
 * No date, no video, no item list, no house number, no parking (shorter on purpose, since 30 Nov 2026).
 * Until step 4 nothing is on the server: the answers live in this browser draft. Step 4 creates the lead and completes it.
 */
export type QuickDraft = { from: Address; to: Address; step: number; theme: FlowTheme; landing: string; t: number };
const KEY = 'mm_quick_g2';
const MAX_AGE = 3 * 864e5;

export const emptyQuickAddress = (): Address => ({ ...emptyAddress() });

export function loadQuick(): QuickDraft | null {
  try {
    const d: QuickDraft | null = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (d && d.from && d.to && Date.now() - d.t < MAX_AGE) return d;
  } catch { /* private mode */ }
  return null;
}
export function saveQuick(d: Omit<QuickDraft, 't'>) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...d, t: Date.now() })); } catch { /* private mode */ }
}
export function clearQuick() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}

/** One address: city, street, floor, elevator or stairs (no elevator size in G). */
export function validateQuick(a: Address, locale: Locale = 'he'): Partial<Record<keyof Address, string>> {
  const m = t(locale).msg;
  const e: Partial<Record<keyof Address, string>> = {};
  if (!a.city.trim()) e.city = m.city;
  if (!(a.street || '').trim()) e.street = m.street;
  if (!a.floor.trim()) e.floor = m.floor;
  if (a.elevator == null) e.elevator = m.elevator;
  return e;
}

/** What is saved on the lead: `address` = the street (no house number in G). */
export const quickAddr = (a: Address) => ({ ...a, street: (a.street || '').trim(), number: '', address: (a.street || '').trim(), elevator: a.elevator ?? false, elevator_type: '' as const });
