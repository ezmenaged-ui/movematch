import { DEFAULT_LOCALE, t, type Locale } from '@/lib/i18n';

/** Consent line shown under the first-step submit button (Israeli Privacy Protection Law §11 notice + messaging consent). */
/** text: a funnel's own consent wording (funnel H: "MoveMatch will contact me", lib/i18n → concierge.consent). */
export function LegalNote({ className = '', locale = DEFAULT_LOCALE, text }: { className?: string; locale?: Locale; text?: string }) {
  const d = t(locale).legal;
  return (
    <p className={`legal-note ${className}`}>
      <span>{text || d.consent}</span>
      {' '}<a href="/terms" target="_blank">{d.terms}</a> · <a href="/privacy" target="_blank">{d.privacy}</a>
    </p>
  );
}
