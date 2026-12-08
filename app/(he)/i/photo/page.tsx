import { ThemedLanding } from '@/components/themed/ThemedLanding';
import { publicMovers } from '@/lib/publicMovers';
import { he } from '@/lib/i18n/he';

/** Mover cards under the card come from the database; refreshed every 5 minutes, like /our-movers. */
export const revalidate = 300;
export const metadata = { title: he.concierge.meta.title, description: he.concierge.meta.description };

/**
 * Funnel I (8 Dec 2026): funnel H's exact twin (/h/photo), kept apart only for tracking: GA4 funnel = 'i', leads stored as
 * variant 'concierge_i' (operator only, like H). Microsoft Clarity does not run on /i (components/Clarity.tsx). Hebrew only.
 */
export default async function Page() { return <ThemedLanding funnel="i" theme="photo" movers={await publicMovers()} />; }
