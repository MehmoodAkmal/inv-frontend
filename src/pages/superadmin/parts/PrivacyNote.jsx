import { useTranslation } from 'react-i18next';
import { cn } from '../../../design-system';

/** Reminder that client sales amounts are never shown to the Smart Counter POS team. */
export default function PrivacyNote({ className }) {
  const { t } = useTranslation();
  return (
    <p
      data-testid="privacy-note"
      className={cn('flex items-start gap-2 text-body-sm text-muted', className)}
    >
      <svg
        className="mt-0.5 h-4 w-4 shrink-0"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={2}
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
        />
      </svg>
      {t('platform.privacyNote')}
    </p>
  );
}
