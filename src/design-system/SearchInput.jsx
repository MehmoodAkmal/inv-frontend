import { useTranslation } from 'react-i18next';
import { cn, focusRing } from './cn';
import { controlClasses } from './controlClasses';
import '../i18n';

/**
 * Search box with a magnifier icon and a clear button. Needs a `label`
 * (used as the accessible name; shown as placeholder unless one is given).
 */
export default function SearchInput({ label, value, onChange, placeholder, className, ...props }) {
  const { t } = useTranslation();
  const name = label ?? t('common.search');
  return (
    <div className={cn('relative', className)} role="search">
      <svg
        className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={2}
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
        />
      </svg>
      <input
        type="search"
        aria-label={name}
        placeholder={placeholder ?? name}
        className={cn(controlClasses, 'pe-11 ps-9 [&::-webkit-search-cancel-button]:hidden')}
        value={value ?? ''}
        onChange={(e) => onChange?.(e.target.value)}
        {...props}
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange?.('')}
          className={cn(
            'absolute end-0 top-0 flex h-11 w-11 items-center justify-center rounded-md text-muted hover:text-fg',
            focusRing
          )}
          aria-label={t('common.clear')}
        >
          <svg
            className="h-4 w-4"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      ) : null}
    </div>
  );
}
