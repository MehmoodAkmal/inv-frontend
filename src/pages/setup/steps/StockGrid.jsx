import { useTranslation } from 'react-i18next';
import { MoneyInput, keepSaved } from '../../../design-system';
import { qtyDecimals } from '../../../utils/quantity';
import NumberInput from '../../stock/parts/NumberInput';
import { formatQty } from '../../stock/stockShared';
import { cellFor } from '../openingStockUtils';

/**
 * One branch's opening stock: a row per product with quantity and cost each.
 * Column titles show above the table on wide screens and above each box on phones.
 */
export default function StockGrid({ items, grid, branchId, inStock, onChange, disabled }) {
  const { t } = useTranslation();
  return (
    <div>
      <div className="hidden grid-cols-[minmax(0,1fr)_8rem_10rem] gap-3 border-b border-border px-1 pb-2 text-caption font-semibold text-muted sm:grid">
        <span>{t('setup.stock.product')}</span>
        <span className="text-end">{t('setup.stock.quantity')}</span>
        <span className="text-end">{t('setup.stock.cost')}</span>
      </div>
      <ul className="divide-y divide-border">
        {items.map((item) => {
          const id = String(item._id);
          const cell = cellFor(grid, branchId, item);
          const have = inStock.get(id) ?? 0;
          return (
            <li key={id} className="grid grid-cols-2 gap-x-3 gap-y-2 px-1 py-3 sm:grid-cols-[minmax(0,1fr)_8rem_10rem] sm:items-center">
              <div className="col-span-2 min-w-0 sm:col-span-1">
                <p className="truncate text-body-sm font-medium text-fg">{item.name}</p>
                <p className="text-caption text-muted">
                  {t(`setup.units.${item.unit}`, item.unit)}
                  {have > 0 && <> · {t('setup.stock.alreadyHave', { qty: formatQty(have) })}</>}
                </p>
              </div>
              <div>
                <span className="mb-1 block text-caption text-muted sm:hidden" aria-hidden="true">
                  {t('setup.stock.quantity')}
                </span>
                <NumberInput
                  aria-label={t('setup.stock.quantityFor', { name: item.name })}
                  value={cell.qty}
                  decimals={qtyDecimals(item.unit)}
                  onChange={(v) => onChange(id, { qty: v })}
                  placeholder="0"
                  disabled={disabled}
                />
              </div>
              <div>
                <span className="mb-1 block text-caption text-muted sm:hidden" aria-hidden="true">
                  {t('setup.stock.cost')}
                </span>
                <MoneyInput
                  aria-label={t('setup.stock.costFor', { name: item.name })}
                  value={cell.cost}
                  onChange={(v) => onChange(id, { cost: keepSaved(v, item.costPrice) })}
                  disabled={disabled}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
