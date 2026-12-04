import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Card, CardHeader, SearchInput, Select, cn } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import DataTable from '../parts/DataTable';
import { formatNumber, formatPct } from '../reportUtils';

const PAGE = 50;

/** Columns for product rows; profit columns only when the figures were sent. */
function productColumns(t, fmtCurr, profit) {
  const money = (v) => <span className="money">{fmtCurr(v, 0)}</span>;
  return [
    {
      key: 'product',
      label: t('reports.stock.product'),
      sort: (r) => r.itemName,
      render: (r) => (
        <span className="block">
          <span className="block font-semibold text-fg">{r.itemName}</span>
          <span className="block text-caption font-normal text-muted">{[r.sku, r.categoryName].filter(Boolean).join(' · ')}</span>
        </span>
      ),
    },
    { key: 'units', label: t('reports.products.units'), align: 'end', sort: (r) => r.unitsSold, render: (r) => <span className="money">{formatNumber(r.unitsSold)}</span> },
    { key: 'netSales', label: t('reports.figures.netSales'), align: 'end', sort: (r) => r.netSales, render: (r) => money(r.netSales) },
    ...(profit
      ? [
          { key: 'cost', label: t('reports.figures.costOfGoods'), align: 'end', sort: (r) => r.costOfGoods, render: (r) => money(r.costOfGoods) },
          {
            key: 'profit',
            label: t('reports.figures.grossProfit'),
            align: 'end',
            sort: (r) => r.grossProfit,
            render: (r) => <span className={cn('money font-semibold', r.grossProfit < 0 ? 'text-danger' : 'text-fg')}>{fmtCurr(r.grossProfit, 0)}</span>,
          },
          { key: 'margin', label: t('reports.products.margin'), align: 'end', sort: (r) => r.marginPct, render: (r) => <span className="money">{formatPct(r.marginPct)}</span> },
        ]
      : []),
    {
      key: 'returns',
      label: t('reports.products.returned'),
      align: 'end',
      sort: (r) => r.returnedUnits,
      render: (r) => <span className={cn('money', r.returnedUnits ? 'text-warning' : 'text-muted')}>{formatNumber(r.returnedUnits)}</span>,
    },
  ];
}

/** Every product sold in the period: search, category filter, sortable columns. */
export default function ProductTable({ products = [], categories = [], profit }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [limit, setLimit] = useState(PAGE);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter(
      (p) =>
        (category === 'all' || String(p.categoryId) === category) &&
        (!q || p.itemName?.toLowerCase().includes(q) || (p.sku ?? '').toLowerCase().includes(q))
    );
  }, [products, query, category]);

  return (
    <Card>
      <CardHeader title={t('reports.products.allTitle')} description={t('reports.products.allHint', { count: products.length })} />
      <div className="space-y-3 p-4">
        <div className="flex flex-col gap-2 sm:flex-row">
          <SearchInput label={t('reports.products.search')} value={query} onChange={setQuery} className="sm:max-w-xs sm:flex-1" />
          <Select
            aria-label={t('reports.products.category')}
            value={category}
            onValueChange={setCategory}
            options={[
              { value: 'all', label: t('reports.products.allCategories') },
              ...categories.map((c) => ({ value: String(c.categoryId), label: c.categoryName || t('reports.products.noCategory') })),
            ]}
            className="sm:w-56"
          />
        </div>
        {filtered.length === 0 ? (
          <p className="rounded-md border border-dashed border-border px-4 py-6 text-center text-body-sm text-muted">{t('reports.products.noMatch')}</p>
        ) : (
          <>
            <DataTable
              label={t('reports.products.allTitle')}
              columns={productColumns(t, fmtCurr, profit)}
              rows={filtered}
              limit={limit}
              rowKey={(r) => r.itemId}
              defaultSort={{ key: profit ? 'profit' : 'netSales', dir: 'desc' }}
            />
            {filtered.length > limit && (
              <Button variant="secondary" onClick={() => setLimit(filtered.length)}>
                {t('reports.products.showAll', { count: filtered.length })}
              </Button>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
