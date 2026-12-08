import { ThemedLanding } from '@/components/themed/ThemedLanding';
import { publicMovers } from '@/lib/publicMovers';
import { callPhone } from '@/lib/callPhone';
import { he } from '@/lib/i18n/he';

/** Mover cards under the card come from the database; refreshed every 5 minutes, like /our-movers. */
export const revalidate = 300;
export const metadata = { title: he.concierge.meta.title, description: he.concierge.meta.description };

/**
 * Funnel J ("call us", 8 Dec 2026): funnel H's page, with a big "call us now" button at the top of the lead card, above the
 * form and everything else (components/themed/CallCta.tsx). The number (lib/callPhone.ts) is only in the tel: link, never
 * shown. The form below works like H's (variant 'call', operator only), then /j/steps. Hebrew only.
 * Note: /j/<token> is the crew job sheet; /j/photo and /j/steps are static routes and take precedence over it.
 */
export default async function Page() { return <ThemedLanding funnel="j" theme="photo" movers={await publicMovers()} callPhone={callPhone()} />; }
