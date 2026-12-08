import 'server-only';

/**
 * Funnel J (/j): the number the "call us" button dials (owner, 8 Dec 2026: "get people to call me"). It is the owner's own
 * phone, so it is never written on the page as text: it only sits in the button's tel: link (the phone's dialer shows it once
 * the visitor taps). Set CALL_PHONE in Vercel (any format, e.g. 054-6677361) to change it; the default is the owner's number.
 */
export function callPhone(): string {
  const raw = (process.env.CALL_PHONE || '054-6677361').replace(/[^\d+]/g, '');
  if (raw.startsWith('+')) return raw;
  if (raw.startsWith('972')) return '+' + raw;
  return '+972' + raw.replace(/^0/, '');
}
