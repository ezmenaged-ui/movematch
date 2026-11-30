import { cityInText } from './areas';
import { cityInTextEn } from './cities';

/** The city in a free-text address (Hebrew or English names) → the Hebrew name we save; '' if none is recognised. */
export const detectCity = (text: string | null | undefined) => cityInText(text) || cityInTextEn(text);
