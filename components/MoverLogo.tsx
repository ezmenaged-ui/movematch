import { Truck } from 'lucide-react';

/** Funnel H: a blurred stand-in for the logo and the name (nothing of the real mover is in the page). */
export function HiddenLogo({ size = 56 }: { size?: number }) {
  return <span className="mv-logo mv-hidden" style={{ width: size, height: size }} aria-hidden><Truck size={size * 0.45} strokeWidth={1.5} /></span>;
}
export function HiddenName({ label, aria }: { label: string; aria: string }) {
  return <span className="mv-hidden-name" aria-label={aria}><span className="mv-blur" aria-hidden>הובלות ומשלוחים בע״מ</span><small aria-hidden>{label}</small></span>;
}

/** Mover logo, or a monogram tile when there is none. */
export function MoverLogo({ id, hasLogo, name, size = 56 }: { id: string | null; hasLogo: boolean; name: string; size?: number }) {
  if (id && hasLogo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="mv-logo" src={`/api/movers/${id}/logo`} alt={name} width={size} height={size} style={{ width: size, height: size }} />;
  }
  const letter = name.trim().replace(/^הובלות\s+/, '').charAt(0);
  return (
    <span className="mv-logo mv-mono" style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden>
      {letter || <Truck size={size * 0.45} strokeWidth={1.5} />}
    </span>
  );
}
