'use client';
import { t, type Locale } from './i18n';
import { type Address, emptyAddress, emptyWhen, type When } from './validate';
import type { FlowTheme } from './handoff';

/**
 * Funnel G ("quick", variant 'quick'): the client answers everything first and leaves name + phone last.
 *   1 (landing card, /g/photo): from + to: city, street, floor, elevator (with an elevator: its size); rooms for the origin.
 *   2 when · 3 video (kept in the browser, required) · 4 name + phone (the lead is created here, then the video uploads)
 *   5 done (the lead is marked complete once the video has uploaded, or after UPLOAD_WAIT_MS at the latest).
 * Until step 4 nothing is on the server: the answers live in this browser draft.
 * No house number and no parking question (shorter on purpose); movers see "street" and floor/elevator.
 */
export type QuickDraft = { from: Address; to: Address; when: When; priority: number; step: number; theme: FlowTheme; landing: string; t: number };
const KEY = 'mm_quick_g1';
const MAX_AGE = 3 * 864e5;

export const emptyQuickAddress = (origin = false): Address => ({ ...emptyAddress(), ...(origin ? { rooms: '' as const } : {}) });

export function loadQuick(): QuickDraft | null {
  try {
    const d: QuickDraft | null = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (d && d.from && d.to && Date.now() - d.t < MAX_AGE) return { ...d, when: d.when || emptyWhen(), priority: d.priority || 3 };
  } catch { /* private mode */ }
  return null;
}
export function saveQuick(d: Omit<QuickDraft, 't'>) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...d, t: Date.now() })); } catch { /* private mode */ }
}
export function clearQuick() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}

/** Page-1 checks for one address: city, street, floor, elevator (+ its size); rooms for the origin. */
export function validateQuick(a: Address, origin: boolean, locale: Locale = 'he'): Partial<Record<keyof Address, string>> {
  const m = t(locale).msg;
  const e: Partial<Record<keyof Address, string>> = {};
  if (origin && !a.rooms) e.rooms = m.rooms;
  if (!a.city.trim()) e.city = m.city;
  if (!(a.street || '').trim()) e.street = m.street;
  if (!a.floor.trim()) e.floor = m.floor;
  if (a.elevator == null) e.elevator = m.elevator;
  if (a.elevator === true && !a.elevator_type) e.elevator_type = m.elevatorType;
  return e;
}

/** What is saved on the lead: `address` = the street (no house number in G). */
export const quickAddr = (a: Address) => ({ ...a, street: (a.street || '').trim(), number: '', address: (a.street || '').trim(), elevator: a.elevator ?? false });

/** After name + phone, wait at most this long for the video upload before the lead is marked complete anyway. */
export const UPLOAD_WAIT_MS = 120_000;
