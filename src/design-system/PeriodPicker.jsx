import { useTranslation } from 'react-i18next';
import { cn, focusRing } from './cn';
import DateInput from './DateInput';
import Select from './Select';
import { PERIOD_TYPES, fromISODate, getPeriod, karachiToday, shiftPeriod, startOfDay, toISODate } from './period';
import { formatPeriod } from './formatPeriod';
import '../i18n';

function Arrow({ dir, label, onClick, disabled }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={cn(
        'flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-border bg-surface-raised text-fg hover:bg-surface disabled:opacity-40',
        focusRing
      )}
    >
      <svg
        className="h-4 w-4 rtl:rotate-180"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={2}
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d={dir === 'prev' ? 'M15 19l-7-7 7-7' : 'M9 5l7 7-7 7'}
        />
      </svg>
    </button>
  );
}

/**
 * Choose a reporting period: Today / This week / Month / Quarter / Year / Custom.
 * Quarters and years follow the July–June financial year. Arrows step to the
 * previous / next period. value and onChange use { type, start, end }.
 */
export default function PeriodPicker({
  value,
  onChange,
  weekStartsOn = 1,
  className,
  today = karachiToday(),
}) {
  const { t, i18n } = useTranslation();
  const period = value ?? getPeriod('month', today);
  const next = shiftPeriod(period, 1);
  const nextIsFuture = next.start > startOfDay(today);

  const changeType = (type) => {
    if (type === 'custom') {
      onChange?.(getPeriod('custom', today, { start: period.start, end: period.end }));
    } else {
      onChange?.(getPeriod(type, today, { weekStartsOn }));
    }
  };

  const changeCustom = (key, iso) => {
    const date = fromISODate(iso);
    if (!date) return;
    onChange?.(getPeriod('custom', today, { ...period, [key]: date }));
  };

  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      <Select
        aria-label={t('period.label')}
        value={period.type}
        onValueChange={changeType}
        options={PERIOD_TYPES.map((type) => ({ value: type, label: t(`period.${type}`) }))}
        triggerClassName="w-36"
      />
      {period.type === 'custom' ? (
        <div className="flex items-start gap-2">
          <DateInput
            label={t('period.from')}
            labelHidden
            className="w-44"
            value={toISODate(period.start)}
            max={toISODate(period.end)}
            onChange={(iso) => changeCustom('start', iso)}
          />
          <span className="flex h-11 items-center text-body-sm text-muted" aria-hidden="true">
            –
          </span>
          <DateInput
            label={t('period.to')}
            labelHidden
            className="w-44"
            value={toISODate(period.end)}
            min={toISODate(period.start)}
            onChange={(iso) => changeCustom('end', iso)}
          />
        </div>
      ) : (
        <div className="flex items-center gap-1">
          <Arrow
            dir="prev"
            label={t('period.previous')}
            onClick={() => onChange?.(shiftPeriod(period, -1))}
          />
          <span
            className="min-w-[9rem] px-2 text-center text-body-sm font-medium text-fg"
            aria-live="polite"
          >
            {formatPeriod(period, t, i18n.language)}
          </span>
          <Arrow
            dir="next"
            label={t('period.next')}
            disabled={nextIsFuture}
            onClick={() => onChange?.(next)}
          />
        </div>
      )}
    </div>
  );
}
