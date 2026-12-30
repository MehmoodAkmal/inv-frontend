import { useTranslation } from 'react-i18next';
import { Input, MoneyInput, cn, focusRing, keepSaved } from '../../../design-system';
import { noPrice } from '../../../utils/openPrice';
import { qtyDecimals } from '../../../utils/quantity';
import NumberInput from '../parts/NumberInput';
import { useMoney } from '../../dayclose/useMoney';
import { lineSellsBelowCost, lineValue } from './stockInUtils';

/** One product being received: quantity, cost price, optional new selling price and lot code. */
export default function StockInLine({
  line,
  item,
  errors,
  showErrors,
  serverErrors,
  onChange,
  onRemove,
  disabled,
  canSetPrice = true,
  highlight = false,
}) {
  const { t } = useTranslation();
  const money = useMoney();
  // The form's own check first; else what the server said about this line (already translated)
  const err = (field) => (showErrors && errors?.[field] ? t(errors[field]) : serverErrors?.[field]);
  const set = (field) => (v) => onChange({ ...line, [field]: v });

  return (
    <li
      className={cn(
        'rounded-lg border border-border bg-surface-raised p-3 shadow-sm',
        highlight && 'border-primary ring-2 ring-primary/40'
      )}
      data-testid="stockin-line"
      data-line={line.itemId}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 pt-2">
          <p className="truncate text-body-sm font-semibold text-fg">{item?.name ?? '…'}</p>
          {item?.sku && <p className="text-caption text-muted">{item.sku}</p>}
        </div>
        <button
          type="button"
          onClick={onRemove}
          disabled={disabled}
          className={cn(
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted hover:bg-fg/5 hover:text-danger',
            focusRing
          )}
          aria-label={t('transfers.form.remove', { name: item?.name ?? '' })}
        >
          <svg
            className="h-5 w-5"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
      <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <NumberInput
          label={t('stockIn.line.quantity')}
          required
          value={line.quantity}
          decimals={qtyDecimals(item?.unit)}
          onChange={set('quantity')}
          error={err('quantity')}
          disabled={disabled}
        />
        <MoneyInput
          label={t('stockIn.line.costPrice')}
          required
          value={line.costPrice}
          onChange={(v) => set('costPrice')(keepSaved(v, line.savedCost))}
          error={err('costPrice')}
          disabled={disabled}
        />
        {canSetPrice && (
          <div className="flex flex-col gap-1.5">
            <MoneyInput
              label={t('stockIn.line.sellingPrice')}
              hint={
                noPrice(item)
                  ? t('stockIn.line.noUsualNow')
                  : item
                    ? t('stockIn.line.sellingNow', { price: money(item.sellingPrice) })
                    : undefined
              }
              value={line.sellingPrice}
              onChange={set('sellingPrice')}
              error={err('sellingPrice')}
              disabled={disabled}
            />
            {!err('sellingPrice') && lineSellsBelowCost(line, item) && (
              <p
                className="rounded-md bg-warning/10 p-2 text-caption text-warning"
                role="status"
                data-testid="below-cost-warning"
              >
                {t('stockIn.line.belowCostWarning')}
              </p>
            )}
          </div>
        )}
        <Input
          label={t('stockIn.line.lotCode')}
          hint={t('stockIn.line.lotCodeHint')}
          value={line.lotCode}
          onChange={(e) => set('lotCode')(e.target.value)}
          maxLength={50}
          disabled={disabled}
          error={err('lotCode')}
        />
      </div>
      {serverErrors?.line && (
        <p className="mt-3 text-caption font-medium text-danger" role="alert">
          {serverErrors.line}
        </p>
      )}
      <p className="mt-3 flex justify-between border-t border-border pt-2 text-body-sm">
        <span className="text-muted">{t('stockIn.line.value')}</span>
        <span className="money font-semibold text-fg">{money(lineValue(line))}</span>
      </p>
    </li>
  );
}
