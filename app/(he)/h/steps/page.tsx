import { QuickSteps } from '@/components/QuickSteps';
export const metadata = { title: 'MoveMatch · בודקים בשבילכם מחירים', robots: { index: false } };
/** Funnel H after the landing card: the same steps as /g/steps with H's wording (components/QuickSteps.tsx). */
export default function Page() { return <QuickSteps funnel="h" />; }
