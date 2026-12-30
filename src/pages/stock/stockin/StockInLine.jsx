import { useTranslation } from 'react-i18next';
import { Input, MoneyInput, cn, focusRing, keepSaved } from '../../../design-system';
import { noPrice } from '../../../utils/openPrice';
import { manyWord, unitCountText } from '../../../utils/packs';
import { qtyDecimals } from '../../../utils/quantity';
import NumberInput from '../parts/NumberInput';
import { isolate } from '../../dayclose/closeShare';
import { useMoney } from '../../dayclose/useMoney';
import { isolateAuto } from '../../purchases/purchaseRules';
import QuickFilter from '../parts/QuickFilter';
import { lineCost, lineQty, lineSellsBelowCost, lineValue, switchLine } from './stockInUtils';

const capital = (word) => word.charAt(0).toUpperCase() + word.slice(1);

/** One product being received: quantity and cost price (in packs or loose), optional new selling price and lot code. */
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
  const looseWord = capital(manyWord(item?.unit ?? 'piece', t));
  // The form's own check first; else what the server said about this line (already translated)
  const err = (field) => (showErrors && errors?.[field] ? t(errors[field], { unit: looseWord }) : serverErrors?.[field]);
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
      {line.pack && (
        <QuickFilter
          className="mt-2"
          label={t('stockIn.line.typeIn')}
          value={line.inPacks ? 'packs' : 'loose'}
          onChange={(v) => !disabled && onChange(switchLine(line, v === 'packs'))}
          options={[
            { value: 'packs', label: capital(manyWord(line.pack.name, t)) },
            { value: 'loose', label: looseWord },
          ]}
        />
      )}
      <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {line.inPacks ? (
          <>
            {/* Decimals can be typed, to say that half a bag goes in kg: without the dot 2.5 would become 25 */}
            <NumberInput
              label={t(`packs.howMany.${line.pack.name}`)}
              hint={t('stockIn.line.packSize', { pack: t(`packs.${line.pack.name}`), size: unitCountText(line.pack.size, item?.unit, t) })}
              required
              value={line.packs}
              decimals={3}
              onChange={set('packs')}
              error={err('quantity')}
              disabled={disabled}
            />
            <MoneyInput
              label={t(`packs.costOf.${line.pack.name}`)}
              required
              value={line.packCost}
              onChange={set('packCost')}
              error={err('costPrice')}
              disabled={disabled}
            />
            {lineQty(line) > 0 && line.packCost !== '' && (
              <p className="text-body-sm font-semibold text-fg sm:col-span-2" role="status" data-testid="pack-result">
                {t('stockIn.line.packResult', {
                  qty: isolateAuto(unitCountText(lineQty(line), item?.unit, t)),
                  cost: isolateAuto(t(`packs.each.${item?.unit ?? 'piece'}`, { price: isolate(money(lineCost(line))) })),
                })}
              </p>
            )}
          </>
        ) : (
          <>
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
          </>
        )}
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
