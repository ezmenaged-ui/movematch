import { QuickSteps } from '@/components/QuickSteps';
export const metadata = { title: 'MoveMatch · בודקים בשבילכם מחירים', robots: { index: false } };
/** Funnel I after the landing card: the same steps as /h/steps (components/QuickSteps.tsx). */
export default function Page() { return <QuickSteps funnel="i" />; }
