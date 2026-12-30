import { useTranslation } from 'react-i18next';
import { Badge, BranchDot, cn, focusRing } from '../../design-system';
import { stockLevel } from './stockUtils';
import { formatQty } from './stockShared';
import PackText from '../../components/PackText';

const QTY_TONE = { out: 'text-danger font-semibold', low: 'text-warning font-semibold', ok: 'text-fg' };

function RowBadge({ row }) {
  const { t } = useTranslation();
  if (row.isOut) return <Badge variant="danger">{t('stock.level.out')}</Badge>;
  if (row.isLow) return <Badge variant="warning">{t('stock.level.low')}</Badge>;
  return <Badge variant="success">{t('stock.level.ok')}</Badge>;
}

/**
 * A branch quantity. When the product's total is fine, a short branch is only
 * tinted as a warning (it is not "out" of the product). Otherwise the red / amber
 * follows that branch's own level.
 */
function Qty({ qty, row, className }) {
  const own = stockLevel(qty, row.reorderLevel);
  const level = row.totalLevel === 'ok' && own !== 'ok' ? 'low' : own;
  return (
    <span className={cn('money', QTY_TONE[level], className)}>
      {formatQty(qty)}
      <PackText qty={qty} item={row} />
    </span>
  );
}

/**
 * Products with one quantity column per shown branch (and a total when there
 * is more than one). On phones each product becomes a card.
 * columns: [{ id, name, colorClass }]
 */
export default function StockTable({ rows, columns, onOpen }) {
  const { t } = useTranslation();
  const showTotal = columns.length > 1;

  return (
    <>
      {/* Desktop and tablet */}
      <div className="hidden overflow-x-auto rounded-lg border border-border bg-surface-raised md:block">
        <table className="w-full text-body-sm">
          <thead className="border-b border-border bg-surface text-caption font-semibold uppercase tracking-wide text-muted">
            <tr>
              <th scope="col" className="px-4 py-3 text-start">{t('stock.table.product')}</th>
              {columns.map((c) => (
                <th key={c.id} scope="col" className="whitespace-nowrap px-4 py-3 text-end">
                  <span className="inline-flex items-center gap-1.5">
                    <BranchDot colorClass={c.colorClass} />
                    <span className="normal-case">{c.name}</span>
                  </span>
                </th>
              ))}
              {showTotal && <th scope="col" className="px-4 py-3 text-end">{t('stock.table.total')}</th>}
              <th scope="col" className="px-4 py-3 text-start">{t('stock.table.status')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => (
              <tr key={r.id} className="cursor-pointer hover:bg-surface" onClick={() => onOpen(r)}>
                <td className="px-4 py-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpen(r);
                    }}
                    className={cn('min-h-touch rounded text-start', focusRing)}
                  >
                    <span className="block font-semibold text-fg">{r.name}</span>
                    <span className="block text-caption text-muted">
                      {[r.sku, r.categoryName].filter(Boolean).join(' · ')}
                    </span>
                  </button>
                </td>
                {columns.map((c) => (
                  <td key={c.id} className="px-4 py-2 text-end">
                    <Qty qty={r.byBranch[c.id]} row={r} />
                  </td>
                ))}
                {showTotal && (
                  <td className="px-4 py-2 text-end">
                    <span className="money font-bold text-fg">
                      {formatQty(r.total)}
                      <PackText qty={r.total} item={r} />
                    </span>
                  </td>
                )}
                <td className="px-4 py-2">
                  <RowBadge row={r} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Phone: one card per product */}
      <ul className="space-y-2 md:hidden">
        {rows.map((r) => (
          <li key={r.id}>
            <button
              type="button"
              onClick={() => onOpen(r)}
              className={cn(
                'w-full rounded-lg border border-border bg-surface-raised p-3 text-start hover:bg-surface',
                focusRing
              )}
            >
              <span className="flex items-start justify-between gap-2">
                <span className="min-w-0">
                  <span className="block font-semibold text-fg">{r.name}</span>
                  <span className="block truncate text-caption text-muted">
                    {[r.sku, r.categoryName].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <RowBadge row={r} />
              </span>
              <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-body-sm">
                {columns.map((c) => (
                  <span key={c.id} className="inline-flex items-center gap-1.5">
                    <BranchDot colorClass={c.colorClass} />
                    <span className="text-muted">{c.name}</span>
                    <Qty qty={r.byBranch[c.id]} row={r} />
                  </span>
                ))}
                {showTotal && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="text-muted">{t('stock.table.total')}</span>
                    <span className="money font-bold text-fg">
                      {formatQty(r.total)}
                      <PackText qty={r.total} item={r} />
                    </span>
                  </span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
