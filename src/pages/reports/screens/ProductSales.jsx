import { useTranslation } from 'react-i18next';
import { Card, CardHeader, EmptyState, Tabs, TabsContent, TabsList, TabsTrigger } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import ReportFrame from '../parts/ReportFrame';
import KpiCard from '../parts/KpiCard';
import DataTable from '../parts/DataTable';
import ReportIcon from '../parts/ReportIcon';
import ListSkeleton from '../../stock/parts/ListSkeleton';
import RankedList from './RankedList';
import ProductTable from './ProductTable';
import { useReportFrame } from '../useReportFrame';
import { useReport } from '../useReport';
import { formatNumber, formatPct } from '../reportUtils';
import { rankingTabs } from '../reportData';

/** "What sells, and what makes money?" — top and bottom products, categories, every product. */
export default function ProductSales() {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const frame = useReportFrame();
  const q = useReport('product-sales', frame.apiParams);
  const res = q.data;
  const d = res?.data;
  const totals = d?.totals;
  const profit = typeof totals?.grossProfit === 'number';
  const loading = q.isLoading || !d;
  const tabs = rankingTabs(profit);

  const ranked = (key) =>
    (d?.[key] ?? []).map((p) => ({
      id: p.itemId,
      name: p.itemName,
      value: key.endsWith('Profit') ? p.grossProfit : p.unitsSold,
      display: key.endsWith('Profit') ? fmtCurr(p.grossProfit, 0) : `${formatNumber(p.unitsSold)} ${p.unit ?? ''}`.trim(),
      detail: key.endsWith('Profit') ? t('reports.products.unitsShort', { units: formatNumber(p.unitsSold) }) : fmtCurr(p.netSales, 0),
    }));

  const categoryColumns = [
    { key: 'category', label: t('reports.products.category'), sort: (r) => r.categoryName, render: (r) => r.categoryName || t('reports.products.noCategory') },
    { key: 'count', label: t('reports.products.productCount'), align: 'end', sort: (r) => r.productCount, render: (r) => <span className="money">{formatNumber(r.productCount)}</span> },
    { key: 'units', label: t('reports.products.units'), align: 'end', sort: (r) => r.unitsSold, render: (r) => <span className="money">{formatNumber(r.unitsSold)}</span> },
    { key: 'netSales', label: t('reports.figures.netSales'), align: 'end', sort: (r) => r.netSales, render: (r) => <span className="money">{fmtCurr(r.netSales, 0)}</span> },
    ...(profit
      ? [
          { key: 'profit', label: t('reports.figures.grossProfit'), align: 'end', sort: (r) => r.grossProfit, render: (r) => <span className="money font-semibold">{fmtCurr(r.grossProfit, 0)}</span> },
          { key: 'margin', label: t('reports.products.margin'), align: 'end', sort: (r) => r.marginPct, render: (r) => <span className="money">{formatPct(r.marginPct)}</span> },
        ]
      : []),
  ];

  const getExport = (tr) => {
    const productCols = [
      { label: tr('reports.stock.product') },
      { label: 'SKU' },
      { label: tr('reports.products.category') },
      { label: tr('reports.products.units'), number: true },
      { label: tr('reports.figures.netSales'), money: true },
      ...(profit
        ? [
            { label: tr('reports.figures.costOfGoods'), money: true },
            { label: tr('reports.figures.grossProfit'), money: true },
            { label: tr('reports.products.margin'), pct: true },
          ]
        : []),
      { label: tr('reports.products.returned'), number: true },
    ];
    return {
      sections: [
        {
          title: tr('reports.products.byCategory'),
          columns: [
            { label: tr('reports.products.category') },
            { label: tr('reports.products.productCount'), number: true },
            { label: tr('reports.products.units'), number: true },
            { label: tr('reports.figures.netSales'), money: true },
            ...(profit ? [{ label: tr('reports.figures.grossProfit'), money: true }, { label: tr('reports.products.margin'), pct: true }] : []),
          ],
          rows: (d?.byCategory ?? []).map((c) => [
            c.categoryName || tr('reports.products.noCategory'),
            c.productCount,
            c.unitsSold,
            c.netSales,
            ...(profit ? [c.grossProfit, c.marginPct] : []),
          ]),
        },
        {
          title: tr('reports.products.allTitle'),
          columns: productCols,
          rows: (d?.products ?? []).map((p) => [
            p.itemName,
            p.sku ?? '',
            p.categoryName ?? '',
            p.unitsSold,
            p.netSales,
            ...(profit ? [p.costOfGoods, p.grossProfit, p.marginPct] : []),
            p.returnedUnits,
          ]),
        },
      ],
    };
  };

  return (
    <ReportFrame
      reportId="products"
      title={t('nav.items.productSales')}
      question={t('reports.catalog.products')}
      frame={frame}
      response={res}
      loading={loading}
      fetching={q.isFetching}
      error={q.error}
      onRetry={() => q.refetch()}
      getExport={d ? getExport : null}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard loading={loading} label={t('reports.products.productsSold')} value={totals && formatNumber(totals.productCount)} />
        <KpiCard loading={loading} label={t('reports.products.units')} value={totals && formatNumber(totals.unitsSold)} />
        <KpiCard loading={loading} label={t('reports.figures.netSales')} value={totals && fmtCurr(totals.netSales, 0)} />
        {profit && (
          <KpiCard
            loading={loading}
            label={t('reports.figures.grossProfit')}
            value={fmtCurr(totals.grossProfit, 0)}
            detail={t('reports.kpi.margin', { pct: formatPct(totals.marginPct) })}
          />
        )}
      </div>

      {loading ? (
        <ListSkeleton rows={6} className="h-12" />
      ) : (d.products ?? []).length === 0 ? (
        <EmptyState icon={<ReportIcon name="tag" />} title={t('reports.empty.noSales')} message={t('reports.empty.noSalesDetail')} />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader title={t('reports.products.rankingTitle')} />
              <div className="px-4 pb-2">
                <Tabs defaultValue={tabs[0]}>
                  <TabsList aria-label={t('reports.products.rankingTitle')}>
                    {tabs.map((key) => (
                      <TabsTrigger key={key} value={key}>
                        {t(`reports.products.${key}`)}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                  {tabs.map((key) => (
                    <TabsContent key={key} value={key} className="pt-2">
                      <RankedList
                        items={ranked(key)}
                        tone={key.endsWith('Profit') ? 'success' : 'primary'}
                        label={t(`reports.products.${key}`)}
                        emptyText={t('reports.empty.noSales')}
                      />
                    </TabsContent>
                  ))}
                </Tabs>
              </div>
            </Card>
            <section aria-label={t('reports.products.byCategory')}>
              <h2 className="mb-2 text-body font-semibold text-fg">{t('reports.products.byCategory')}</h2>
              <DataTable
                label={t('reports.products.byCategory')}
                columns={categoryColumns}
                rows={d.byCategory ?? []}
                rowKey={(r) => String(r.categoryId)}
                defaultSort={{ key: 'netSales', dir: 'desc' }}
              />
            </section>
          </div>
          <ProductTable products={d.products} categories={d.byCategory ?? []} profit={profit} />
        </>
      )}
    </ReportFrame>
  );
}
