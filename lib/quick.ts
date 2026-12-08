'use client';
import { t, type Locale } from './i18n';
import { type Address, emptyAddress } from './validate';
import type { FlowTheme } from './handoff';
import { detectCity } from './addrCity';

/**
 * Funnel G ("quick", variant 'quick'): four short steps, name + phone last.
 *   1 (landing card, /g/photo): from: one free-text address box + floor, and a yes/no elevator switch.
 *   2 to: the same three questions · 3 rooms in the current home (a dropdown) · 4 name + phone → 5 done.
 * No date, no video, no item list, no house number, no parking (shorter on purpose, since 30 Nov 2026).
 * Until step 4 nothing is on the server: the answers live in this browser draft. Step 4 creates the lead and completes it.
 * Funnel H ("concierge", /h/photo, 4 Dec 2026) runs the same steps with its own wording, variant and draft (QUICK below);
 * so do I (/i, H's twin) and J (/j, H plus a call button), 8 Dec 2026.
 */
export type QuickDraft = { from: Address; to: Address; step: number; theme: FlowTheme; landing: string; t: number };
export type QuickFunnel = 'g' | 'h' | 'i' | 'j';
export { isConciergeFunnel } from './validate';
/** Per funnel: DB variant, landing page, follow-up page, and the browser draft's key (separate, so G and H never mix). */
export const QUICK = {
  g: { variant: 'quick', landing: '/g/photo', steps: '/g/steps', key: 'mm_quick_g3' },
  h: { variant: 'concierge', landing: '/h/photo', steps: '/h/steps', key: 'mm_quick_h1' },
  // I: H's exact twin under its own letter, for tracking (8 Dec 2026). J: H with a "call us" button on top (8 Dec 2026).
  i: { variant: 'concierge_i', landing: '/i/photo', steps: '/i/steps', key: 'mm_quick_i1' },
  j: { variant: 'call', landing: '/j/photo', steps: '/j/steps', key: 'mm_quick_j1' },
} as const;
const MAX_AGE = 3 * 864e5;

export const emptyQuickAddress = (): Address => ({ ...emptyAddress() });

export function loadQuick(f: QuickFunnel = 'g'): QuickDraft | null {
  try {
    const d: QuickDraft | null = JSON.parse(localStorage.getItem(QUICK[f].key) || 'null');
    if (d && d.from && d.to && Date.now() - d.t < MAX_AGE) return d;
  } catch { /* private mode */ }
  return null;
}
export function saveQuick(d: Omit<QuickDraft, 't'>, f: QuickFunnel = 'g') {
  try { localStorage.setItem(QUICK[f].key, JSON.stringify({ ...d, t: Date.now() })); } catch { /* private mode */ }
}
export function clearQuick(f: QuickFunnel = 'g') {
  try { localStorage.removeItem(QUICK[f].key); } catch { /* ignore */ }
}

/**
 * One address: the address text (street, number and city in one box), floor, elevator yes/no.
 * Any text is accepted (owner, 2 Dec 2026): a Google suggestion is offered but never required, and no city is demanded.
 * Before, a missing city stopped the page with a red "no city found" message, and a real visitor gave up there.
 * No city found → the lead is saved with city '' and the operator routes it by hand.
 */
export function validateQuick(a: Address, locale: Locale = 'he'): Partial<Record<keyof Address, string>> {
  const m = t(locale).msg, q = t(locale).quick;
  const e: Partial<Record<keyof Address, string>> = {};
  if (!(a.address || '').trim()) e.address = q.addressErr;
  if (!a.floor.trim()) e.floor = m.floor;
  if (a.elevator == null) e.elevator = q.elevatorErr;
  return e;
}

/**
 * What is saved on the lead: `address` = the full text the client typed; `city` = Google's city of a picked suggestion, or
 * the city found in the text (components/AddressBox.tsx, lib/addrCity.ts), which routes the lead to the movers of that area. No city found → '' and the operator routes it by hand.
 */
export const quickAddr = (a: Address) => {
  const text = (a.address || '').trim();
  // street = the whole text: the server (lib/sanitize.ts) rebuilds `address` from street + number, so an empty street would blank it.
  return { ...a, city: a.city || detectCity(text), street: text, number: '', address: text, elevator: a.elevator ?? false, elevator_type: '' as const };
};
