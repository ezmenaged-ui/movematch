import { notFound } from 'next/navigation';
import { ThemedLanding } from '@/components/themed/ThemedLanding';
import type { Funnel } from '@/lib/handoff';
import { publicMovers } from '@/lib/publicMovers';
import { callPhone } from '@/lib/callPhone';

/** /qa/<funnel>/<theme>: the same landing page as /<funnel>/<theme>, in the test area (nothing is sent, see lib/qa.ts). */
export const metadata = { title: 'MoveMatch · סביבת בדיקות', robots: { index: false, follow: false } };
const FUNNELS = ['a', 'b', 'c', 'd', 'e', 'g', 'h', 'i', 'j'] as const;
const THEMES = ['photo', 'art'] as const;
/** G, H, I and J exist in the photo design only. */
const PHOTO_ONLY = ['g', 'h', 'i', 'j'];
const themesOf = (f: string): readonly string[] => (PHOTO_ONLY.includes(f) ? ['photo'] : THEMES);
export const dynamicParams = false;
export const revalidate = 300; // G's mover cards
export function generateStaticParams() { return FUNNELS.flatMap((funnel) => themesOf(funnel).map((theme) => ({ funnel, theme }))); }

export default async function Page({ params }: { params: Promise<{ funnel: string; theme: string }> }) {
  const { funnel, theme } = await params;
  if (!(FUNNELS as readonly string[]).includes(funnel) || !themesOf(funnel).includes(theme)) notFound();
  const movers = PHOTO_ONLY.includes(funnel) ? await publicMovers() : undefined; // G, H, I, J show the mover cards, as on /g/photo
  return <ThemedLanding funnel={funnel as Funnel} theme={theme as 'photo' | 'art'} entry="qa" movers={movers} callPhone={funnel === 'j' ? callPhone() : undefined} />;
}
