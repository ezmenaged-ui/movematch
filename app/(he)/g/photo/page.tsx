import { ThemedLanding } from '@/components/themed/ThemedLanding';
import { publicMovers } from '@/lib/publicMovers';

/** Mover cards under the card come from the database; refreshed every 5 minutes, like /our-movers. */
export const revalidate = 300;

/** Funnel G ("quick"), realistic-photo theme: from on the landing card, then /g/steps (to → rooms → name and phone). Hebrew only. */
export default async function Page() { return <ThemedLanding funnel="g" theme="photo" movers={await publicMovers()} />; }
