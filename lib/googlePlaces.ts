'use client';
/**
 * Google address suggestions (Places API (New), through the Maps JavaScript API) for the address boxes of funnels B–G.
 *
 * - Off until `NEXT_PUBLIC_GOOGLE_MAPS_KEY` is set in Vercel: without it the box is a plain text box, as before.
 * - Google's script loads only when someone taps an address box (landing pages stay as light as they are).
 * - Israel only; Hebrew on the Hebrew site, English on /en. The city of a picked address is always read in Hebrew,
 *   because cities are saved in Hebrew (routing by area, lib/areas.ts).
 * - Cost: Google bills each suggestion request (min. 3 letters, after a short pause) and each picked address; one
 *   "session" token per address box groups them, so Google stops billing suggestions after the 12th in one session.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

export const PLACES_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY || '';
export const placesOn = () => !!PLACES_KEY && typeof window !== 'undefined';

let loading: Promise<any> | null = null;

/** Loads Google's script once and returns the "places" library (null when it can't load: the box stays plain). */
export function loadPlaces(lang: string): Promise<any> {
  if (!placesOn()) return Promise.resolve(null);
  if (!loading) {
    loading = new Promise<any>((resolve) => {
      const w = window as any;
      if (w.google?.maps?.importLibrary) { resolve(w.google.maps.importLibrary('places')); return; }
      const cb = '__mmPlacesReady';
      w[cb] = () => resolve(w.google.maps.importLibrary('places'));
      const s = document.createElement('script');
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(PLACES_KEY)}&loading=async&language=${lang}&region=IL&callback=${cb}`;
      s.async = true;
      s.onerror = () => { loading = null; resolve(null); };
      document.head.appendChild(s);
    }).catch(() => null);
  }
  return loading;
}

export type Suggestion = { id: string; text: string; main: string; rest: string; raw: any };

const stripCountry = (s: string) => s.replace(/,\s*(ישראל|Israel)\s*$/i, '').trim();

/** Suggestions for what was typed. `token` = this box's session token (newToken). */
export async function suggest(lib: any, input: string, token: any, lang: string): Promise<Suggestion[]> {
  const { suggestions } = await lib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
    input, sessionToken: token, language: lang, region: 'il', includedRegionCodes: ['il'],
    includedPrimaryTypes: ['street_address', 'premise', 'subpremise', 'route', 'locality'],
  });
  return (suggestions || []).map((s: any) => s.placePrediction).filter(Boolean).map((p: any) => ({
    id: p.placeId,
    text: stripCountry(p.text?.text || ''),
    main: p.mainText?.text || p.text?.text || '',
    rest: stripCountry(p.secondaryText?.text || ''),
    raw: p,
  }));
}

export const newToken = (lib: any) => (lib ? new lib.AutocompleteSessionToken() : null);

/** The Hebrew city (locality) of a picked suggestion; '' if Google has none. Ends the session (one billed details call). */
export async function pickedCity(lib: any, s: Suggestion, lang: string): Promise<string> {
  try {
    // Hebrew site: the prediction's own place keeps the session token. English site: ask for the place in Hebrew.
    const place = lang === 'he' ? s.raw.toPlace() : new lib.Place({ id: s.id, requestedLanguage: 'he' });
    await place.fetchFields({ fields: ['addressComponents'] });
    const comps: any[] = place.addressComponents || [];
    const of = (t: string) => comps.find((c) => (c.types || []).includes(t))?.longText || '';
    return of('locality') || of('administrative_area_level_2') || '';
  } catch {
    return '';
  }
}
