import { useTranslation } from 'react-i18next';
import { Badge, MoneyInput, cn } from '../../design-system';
import { isBelowCost } from '../../forms/rules';
import { formatDay } from '../dayclose/dayCloseUtils';
import { useMoney } from '../dayclose/useMoney';

const COLUMNS = 'md:grid-cols-[minmax(0,2fr)_6rem_6rem_minmax(0,1.2fr)_9rem_6.5rem] md:items-center md:gap-3 md:px-4';

/** Column titles (wide screens only; each row names its own parts for screen readers). */
export function RateHeader() {
  const { t } = useTranslation();
  return (
    <div
      aria-hidden="true"
      className={cn('hidden border-b border-border py-2 text-caption font-semibold text-muted md:grid', COLUMNS)}
    >
      <span>{t('rates.product')}</span>
      <span>{t('rates.unit')}</span>
      <span>{t('rates.cost')}</span>
      <span>{t('rates.last')}</span>
      <span>{t('rates.today')}</span>
      <span>{t('rates.status')}</span>
    </div>
  );
}

/** One product: a card on a phone, a table row on wide screens. */
export default function RateRow({ item, value, rate, isSet, changedElsewhere, error, disabled, onChange, onEnter }) {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  const inputId = `rate-${item.id}`;
  const belowCost = !error && isBelowCost(item.costPrice, rate);
  const describedBy = [belowCost && `${inputId}-cost`, error && `${inputId}-error`].filter(Boolean).join(' ') || undefined;

  return (
    <li
      className={cn(
        'grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 rounded-lg border border-border bg-surface-raised p-4 shadow-sm',
        'md:rounded-none md:border-0 md:py-3 md:shadow-none',
        COLUMNS,
        changedElsewhere && 'border-warning bg-warning/10'
      )}
      data-testid={`rate-row-${item.id}`}
    >
      <p className="ds-name break-words text-body-sm font-semibold text-fg">{item.name}</p>
      <p className="text-body-sm text-muted">{t(`setup.units.${item.unit}`, { defaultValue: item.unit ?? '' })}</p>
      <p className="hidden text-body-sm text-muted md:block">
        <span className="sr-only">{t('rates.cost')} </span>
        <bdi className="money">{money(item.costPrice)}</bdi>
      </p>
      <p className="text-body-sm text-muted">
        <span className="md:sr-only">{t('rates.last')} </span>
        <bdi className="money font-medium text-fg">{money(item.rate)}</bdi>
        {item.rateDay && (
          <>
            {' · '}
            <span className="whitespace-nowrap">{formatDay(item.rateDay, i18n.language)}</span>
          </>
        )}
      </p>
      <MoneyInput
        id={inputId}
        label={t('rates.rateFor', { name: item.name })}
        labelHidden
        className="order-2 col-span-full md:order-none md:col-span-1"
        value={value}
        onChange={onChange}
        error={error}
        disabled={disabled}
        enterKeyHint="next"
        data-rate=""
        aria-describedby={describedBy}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          onEnter(e.currentTarget);
        }}
      />
      {(changedElsewhere || isSet) && (
        <span className="order-1 md:order-none">
          <Badge variant={changedElsewhere ? 'warning' : 'success'}>
            {t(changedElsewhere ? 'rates.changedNow' : 'rates.setToday')}
          </Badge>
        </span>
      )}
      {belowCost && (
        <p id={`${inputId}-cost`} className="order-3 col-span-full text-caption font-medium text-warning">
          {t('rates.belowCost', { cost: money(item.costPrice) })}
        </p>
      )}
    </li>
  );
}
