import { useTranslation } from 'react-i18next';
import { cn } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import { karachiDay } from '../../../utils/dates';
import ReportFrame from '../parts/ReportFrame';
import KpiCard from '../parts/KpiCard';
import ListSkeleton from '../../stock/parts/ListSkeleton';
import StockValueChart from './StockValueChart';
import StockLists from './StockLists';
import StockMovements from './StockMovements';
import { STOCK_LISTS, hasStockValue, movementLines } from '../reportData';
import { useReportFrame } from '../useReportFrame';
import { useReport } from '../useReport';
import { useCanSeeCost } from '../../../utils/useCanSeeCost';
import { changePct, formatNumber, periodText } from '../reportUtils';

/** "What stock do I have, and what moved?" — value now, lists to act on, movements in the period. */
export default function StockReport() {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const frame = useReportFrame();
  const q = useReport('stock', frame.apiParams);
  const res = q.data;
  const d = res?.data;
  const onHand = d?.onHand;
  const m = d?.movements?.total;
  const cm = frame.compare !== 'none' ? res?.compare?.movements?.total : null;
  const compareLabel = cm ? periodText(res?.compareTo, i18n.language) : '';
  const loading = q.isLoading || !d;
  const showBranch = frame.allBranches;
  const canSeeCost = useCanSeeCost();
  // Absent (not 0) without cost rights: then nothing about value is shown or exported
  const showValue = loading ? canSeeCost : hasStockValue(onHand);

  const getExport = (tr) => {
    const listCols = (list) => [
      { label: tr('reports.stock.product') },
      { label: 'SKU' },
      ...(showBranch ? [{ label: tr('reports.branches.branch') }] : []),
      { label: tr('reports.stock.quantity'), number: true },
      ...(list === 'slowMovers' && showValue ? [{ label: tr('reports.stock.value'), money: true }] : []),
      ...(list !== 'slowMovers' ? [{ label: tr('reports.stock.reorderLevel'), number: true }] : []),
      ...(list === 'slowMovers' ? [{ label: tr('reports.stock.lastSold') }] : []),
    ];
    const listRow = (list) => (r) => [
      r.itemName,
      r.sku ?? '',
      ...(showBranch ? [r.branchName] : []),
      r.quantity,
      ...(list === 'slowMovers' && showValue ? [r.stockValue] : []),
      ...(list !== 'slowMovers' ? [r.reorderLevel] : []),
      ...(list === 'slowMovers' ? [r.lastSoldAt ? karachiDay(r.lastSoldAt) : tr('reports.stock.neverSold')] : []),
    ];
    const lines = movementLines(m, cm);
    return {
      sections: [
        {
          title: tr(showValue ? 'reports.stock.valueByBranch' : 'reports.stock.stockByBranch'),
          columns: [
            { label: tr('reports.branches.branch') },
            ...(showValue ? [{ label: tr('reports.stock.value'), money: true }] : []),
            { label: tr('reports.stock.units'), number: true },
            { label: tr('reports.stock.lowStock'), number: true },
            { label: tr('reports.stock.outOfStock'), number: true },
            { label: tr('reports.stock.slowMovers'), number: true },
          ],
          rows: [
            ...(onHand?.branches ?? []).map((b) => [b.branchName, ...(showValue ? [b.stockValue] : []), b.units, b.lowStockCount, b.outOfStockCount, b.slowMoverCount]),
            [tr('reports.total'), ...(showValue ? [onHand?.stockValue] : []), onHand?.units, onHand?.lowStock?.length, onHand?.outOfStock?.length, onHand?.slowMovers?.length],
          ],
        },
        ...STOCK_LISTS.map((list) => ({ title: tr(`reports.stock.${list}`), columns: listCols(list), rows: (onHand?.[list] ?? []).map(listRow(list)) })),
        {
          title: tr('reports.stock.movementsTitle'),
          columns: [
            { label: tr('reports.export.item') },
            { label: tr('reports.stock.units'), number: true },
            ...(cm ? [{ label: tr('reports.export.comparePeriod'), number: true }, { label: tr('reports.export.changePct'), pct: true }] : []),
          ],
          rows: lines.map((l) => [
            l.reason ? `  ${tr(`adjustments.reasons.${l.reason}`, { defaultValue: l.reason })}` : tr(`reports.stock.moves.${l.key}`),
            l.get(m) ?? 0,
            ...(cm ? [l.get(cm) ?? 0, l.signed ? null : changePct(l.get(m), l.get(cm))] : []),
          ]),
        },
      ],
    };
  };

  const transit = onHand?.inTransit;
  return (
    <ReportFrame
      reportId="stock"
      title={t('nav.items.stockReport')}
      question={t('reports.catalog.stock')}
      frame={frame}
      response={res}
      loading={loading}
      fetching={q.isFetching}
      error={q.error}
      onRetry={() => q.refetch()}
      getExport={d ? getExport : null}
    >
      <div className={cn('grid grid-cols-1 gap-4 sm:grid-cols-2', showValue ? 'xl:grid-cols-4' : 'xl:grid-cols-3')}>
        {showValue && (
          <KpiCard loading={loading} label={t('reports.stock.value')} value={onHand && fmtCurr(onHand.stockValue, 0)} detail={t('reports.stock.valueHint')} />
        )}
        <KpiCard
          loading={loading}
          label={t('reports.stock.units')}
          value={onHand && formatNumber(onHand.units)}
          detail={onHand && t('reports.stock.itemsInStock', { count: (onHand.branches ?? []).reduce((s, b) => s + (b.itemsInStock ?? 0), 0) })}
        />
        <KpiCard
          loading={loading}
          label={t('reports.stock.inTransit')}
          value={transit && (showValue ? fmtCurr(transit.value, 0) : formatNumber(transit.units))}
          detail={
            transit &&
            (showValue
              ? t('reports.stock.inTransitDetail', { count: transit.transfers ?? 0, units: formatNumber(transit.units) })
              : t('reports.stock.inTransitCount', { count: transit.transfers ?? 0 }))
          }
        />
        <KpiCard
          loading={loading}
          label={t('reports.stock.needAction')}
          value={onHand && formatNumber((onHand.lowStock?.length ?? 0) + (onHand.outOfStock?.length ?? 0))}
          detail={onHand && t('reports.stock.needActionDetail', { low: onHand.lowStock?.length ?? 0, out: onHand.outOfStock?.length ?? 0 })}
          tone={onHand?.outOfStock?.length ? 'danger' : undefined}
        />
      </div>

      {loading ? (
        <ListSkeleton rows={5} className="h-12" />
      ) : (
        <>
          {showValue && showBranch && (onHand.branches?.length ?? 0) > 1 && <StockValueChart rows={onHand.branches} branches={frame.branches} />}
          <StockLists onHand={onHand} showBranch={showBranch} branches={frame.branches} slowDays={d.slowMoverDays} />
          <StockMovements movements={m} compareMovements={cm} compareLabel={compareLabel} />
        </>
      )}
    </ReportFrame>
  );
}
