import { useTranslation } from 'react-i18next';
import { cn, focusRing } from './cn';

/**
 * A problem with the whole form (no internet, server error, a rule the server
 * checked): shown inside the form, just above the submit row. Renders nothing
 * without a message. `ref` lands on the box (tabIndex -1) so the form can move
 * focus to it; `onRetry` adds a "Try again" button.
 */
export default function FormError({ message, onRetry, className, ref }) {
  const { t } = useTranslation();
  if (!message) return null;
  return (
    <div
      ref={ref}
      role="alert"
      tabIndex={-1}
      className={cn(
        'flex flex-wrap items-center justify-between gap-2 rounded-md border border-danger/30 bg-danger/10 px-3 py-2.5 text-body-sm font-medium text-danger outline-none',
        className
      )}
    >
      <span className="flex items-start gap-2">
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
            d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
          />
        </svg>
        <span>{message}</span>
      </span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className={cn(
            'min-h-touch rounded-md px-3 text-body-sm font-semibold text-danger underline-offset-2 hover:underline',
            focusRing
          )}
        >
          {t('validation.retry')}
        </button>
      )}
    </div>
  );
}
