import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../../../design-system';
import CounterIcon from './CounterIcon';

const TONES = {
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
  info: 'text-info',
};

/**
 * Search / scan box with a one-line message under it. The message line has a
 * fixed height so showing "Added …" or "Not found" never moves the grid.
 */
export default function SearchBar({ inputRef, value, onChange, onKeyDown, onClear, message, updatedLabel, quietSuccess = false, action }) {
  const { t } = useTranslation();
  const flash = message?.tone === 'danger';
  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1" role="search">
          <CounterIcon
            name="search"
            className="pointer-events-none absolute start-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted"
          />
          <input
            ref={inputRef}
            type="text"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-label={t('counter.search.label')}
            placeholder={t('counter.search.placeholder')}
            data-testid="counter-search"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={onKeyDown}
            className={cn(
              'h-14 w-full rounded-lg border-2 bg-surface-raised pe-14 ps-12 text-body text-fg placeholder:text-muted',
              'focus:outline-none focus:ring-2 [&::-webkit-search-cancel-button]:hidden',
              flash
                ? 'border-danger focus:border-danger focus:ring-danger/30'
                : 'border-border focus:border-ring focus:ring-ring/30'
            )}
          />
          {value ? (
            <button
              type="button"
              onClick={onClear}
              className={cn(
                'absolute end-1 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-md text-muted hover:text-fg',
                focusRing
              )}
              aria-label={t('common.clear')}
            >
              <CounterIcon name="close" />
            </button>
          ) : (
            <kbd className="pointer-events-none absolute end-3 top-1/2 hidden -translate-y-1/2 rounded border border-border px-1.5 text-caption text-muted lg:block">
              F2
            </kbd>
          )}
        </div>
        {action}
      </div>
      <div className="flex h-6 items-center justify-between gap-3 px-1 text-caption">
        <p role="status" aria-live="polite" className={cn('min-w-0 truncate font-semibold', TONES[message?.tone])}>
          {/* With the cart on screen its line lights up, so "Added …" is only read out */}
          <span className={quietSuccess && message?.tone === 'success' ? 'sr-only' : undefined}>{message?.text ?? ''}</span>
        </p>
        {updatedLabel && <p className="shrink-0 text-muted">{updatedLabel}</p>}
      </div>
    </div>
  );
}
