import { ThemedLanding } from '@/components/themed/ThemedLanding';
import { publicMovers } from '@/lib/publicMovers';
import { he } from '@/lib/i18n/he';

/** Mover cards under the card come from the database; refreshed every 5 minutes, like /our-movers. */
export const revalidate = 300;
export const metadata = { title: he.concierge.meta.title, description: he.concierge.meta.description };

/**
 * Funnel H ("concierge", 4 Dec 2026): G's page and steps, worded "we are not a moving company: one person from MoveMatch
 * calls you and gets you the prices from all our rated movers". Leads go to the operator only (SMS + email), never to movers.
 * Then /h/steps (to → rooms → name and phone). Hebrew only.
 */
export default async function Page() { return <ThemedLanding funnel="h" theme="photo" movers={await publicMovers()} />; }
