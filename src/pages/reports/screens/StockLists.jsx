import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BranchDot, Card, CardHeader, Tabs, TabsContent, TabsList, TabsTrigger, branchColorClass, cn } from '../../../design-system';
import PackText from '../../../components/PackText';
import { useCurrency } from '../../../utils/currency';
import DataTable from '../parts/DataTable';
import { formatDate } from '../../stock/stockShared';
import { formatNumber } from '../reportUtils';
import { STOCK_LISTS, hasStockValue } from '../reportData';

/** Low / out of stock / slow-moving products, as tabs with counts. */
export default function StockLists({ onHand, showBranch, branches, slowDays }) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const showValue = hasStockValue(onHand);
  const [tab, setTab] = useState('lowStock');

  const columns = (list) => [
    {
      key: 'product',
      label: t('reports.stock.product'),
      sort: (r) => r.itemName,
      render: (r) => (
        <span className="block">
          <span className="block font-semibold text-fg">{r.itemName}</span>
          {r.sku && <span className="block text-caption font-normal text-muted">{r.sku}</span>}
        </span>
      ),
    },
    ...(showBranch
      ? [
          {
            key: 'branch',
            label: t('reports.branches.branch'),
            sort: (r) => r.branchName,
            render: (r) => (
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <BranchDot colorClass={branchColorClass(r.branchId, branches)} />
                {r.branchName}
              </span>
            ),
          },
        ]
      : []),
    {
      key: 'quantity',
      label: t('reports.stock.quantity'),
      align: 'end',
      sort: (r) => r.quantity,
      render: (r) => (
        <span className={cn('money font-semibold', r.quantity <= 0 ? 'text-danger' : list === 'lowStock' ? 'text-warning' : 'text-fg')}>
          {formatNumber(r.quantity)} {r.unit ?? ''}
          <PackText qty={r.quantity} item={r} />
        </span>
      ),
    },
    ...(list === 'slowMovers' && showValue
      ? [
          {
            key: 'value',
            label: t('reports.stock.value'),
            align: 'end',
            sort: (r) => r.stockValue,
            render: (r) => <span className="money">{fmtCurr(r.stockValue, 0)}</span>,
          },
        ]
      : []),
    ...(list !== 'slowMovers'
      ? [
          {
            key: 'reorder',
            label: t('reports.stock.reorderLevel'),
            align: 'end',
            sort: (r) => r.reorderLevel,
            render: (r) => <span className="money text-muted">{formatNumber(r.reorderLevel)}</span>,
          },
        ]
      : []),
    ...(list === 'slowMovers'
      ? [
          {
            key: 'lastSold',
            label: t('reports.stock.lastSold'),
            sort: (r) => r.lastSoldAt ?? '',
            render: (r) => <span className="text-muted">{r.lastSoldAt ? formatDate(r.lastSoldAt, i18n.language) : t('reports.stock.neverSold')}</span>,
          },
        ]
      : []),
  ];

  return (
    <Card>
      <CardHeader title={t('reports.stock.listsTitle')} description={t('reports.stock.nowNote')} />
      <div className="px-4 pb-4">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList aria-label={t('reports.stock.listsTitle')}>
            {STOCK_LISTS.map((list) => (
              <TabsTrigger key={list} value={list}>
                {t(`reports.stock.${list}`)}
                <span className="money ms-1.5 rounded-full bg-fg/10 px-1.5 text-caption">{onHand?.[list]?.length ?? 0}</span>
              </TabsTrigger>
            ))}
          </TabsList>
          {STOCK_LISTS.map((list) => (
            <TabsContent key={list} value={list}>
              {list === 'slowMovers' && <p className="mb-2 text-caption text-muted">{t('reports.stock.slowHint', { days: slowDays ?? 60 })}</p>}
              {(onHand?.[list]?.length ?? 0) === 0 ? (
                <p className="rounded-md border border-dashed border-border px-4 py-6 text-center text-body-sm text-muted">
                  {t(`reports.stock.none.${list}`)}
                </p>
              ) : (
                <DataTable
                  label={t(`reports.stock.${list}`)}
                  columns={columns(list)}
                  rows={onHand[list]}
                  rowKey={(r) => `${r.itemId}-${r.branchId}`}
                  defaultSort={list === 'slowMovers' ? { key: showValue ? 'value' : 'quantity', dir: 'desc' } : { key: 'quantity', dir: 'asc' }}
                />
              )}
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </Card>
  );
}
