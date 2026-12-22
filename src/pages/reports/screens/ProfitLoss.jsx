import { useTranslation } from 'react-i18next';
import { BranchDot, Card, EmptyState, branchColorClass, cn } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import ReportFrame from '../parts/ReportFrame';
import ChangeText from '../parts/ChangeText';
import ReportIcon from '../parts/ReportIcon';
import ListSkeleton from '../../stock/parts/ListSkeleton';
import { useReportFrame } from '../useReportFrame';
import { useReport } from '../useReport';
import { changePct, formatPct, periodText } from '../reportUtils';
import { statementLines } from '../reportData';
import { hasFeature } from '../../../utils/features';

/** "Am I making money?" — sales down to net profit, with the compare period and branches. */
export default function ProfitLoss() {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const frame = useReportFrame();
  const q = useReport('profit-loss', frame.apiParams);
  const res = q.data;
  const d = res?.data;
  const total = d?.total;
  const ct = frame.compare !== 'none' ? res?.compare?.total : null;
  const compareLabel = ct ? periodText(res?.compareTo, i18n.language) : '';
  const branchCols = frame.allBranches && (d?.branches?.length ?? 0) > 1 ? d.branches : [];
  // Expense and salary lines of a shop without them show only when there is an amount
  const nothing = (line) => [total, ct, ...branchCols].every((x) => !line.get(x));
  const lines = statementLines(total, ct).filter((line) => {
    const feature = line.category || line.key.startsWith('expenses') ? 'expenses' : line.key === 'salaries' ? 'salaries' : null;
    if (!feature || hasFeature(frame.user, feature)) return true;
    if (line.kind === 'header') return Boolean(total?.expenses || ct?.expenses);
    return !nothing(line);
  });
  const label = (line) =>
    line.category ? t(`reports.expenseCategory.${line.category}`, { defaultValue: line.category }) : t(`reports.pl.${line.key}`);
  const amount = (line, x) => {
    const v = line.get(x) ?? 0;
    return line.minus && v ? `−${fmtCurr(v, 0)}` : fmtCurr(v, 0);
  };
  const everythingZero = total && !total.revenue && !total.expenses && !total.salaries && !total.costOfGoods;

  const getExport = (tr) => ({
    sections: [
      {
        title: tr('nav.items.profitLoss'),
        columns: [
          { label: tr('reports.export.item') },
          ...branchCols.map((b) => ({ label: b.branchName, money: true })),
          { label: tr('reports.export.thisPeriod'), money: true },
          ...(ct ? [{ label: tr('reports.export.comparePeriod'), money: true }, { label: tr('reports.export.changePct'), pct: true }] : []),
        ],
        rows: lines
          .filter((l) => l.kind !== 'header')
          .map((l) => {
            const name = l.category ? tr(`reports.expenseCategory.${l.category}`, { defaultValue: l.category }) : tr(`reports.pl.${l.key}`);
            const sign = (v) => (l.minus ? -(v ?? 0) : (v ?? 0));
            return [
              l.indent ? `  ${name}` : name,
              ...branchCols.map((b) => sign(l.get(b))),
              sign(l.get(total)),
              ...(ct ? [sign(l.get(ct)), changePct(l.get(total), l.get(ct))] : []),
            ];
          }),
      },
    ],
  });

  const cell = 'px-3 py-2 sm:px-4';
  const rowClass = (line) =>
    cn(
      line.kind === 'subtotal' && 'border-t border-border font-semibold',
      line.kind === 'subtotal-minor' && 'font-medium',
      line.kind === 'total' && 'border-t-2 border-fg/30 bg-surface text-body font-bold',
      line.kind === 'header' && 'text-caption font-semibold uppercase tracking-wide text-muted'
    );

  return (
    <ReportFrame
      reportId="profit-loss"
      title={t('nav.items.profitLoss')}
      question={t('reports.catalog.profitLoss')}
      frame={frame}
      response={res}
      loading={q.isLoading}
      fetching={q.isFetching}
      error={q.error}
      onRetry={() => q.refetch()}
      getExport={d ? getExport : null}
    >
      {q.isLoading || !d ? (
        <ListSkeleton rows={8} className="h-10" />
      ) : (
        <>
          {everythingZero && (
            <EmptyState icon={<ReportIcon name="trend" />} title={t('reports.empty.noSales')} message={t('reports.empty.noSalesDetail')} />
          )}
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-body-sm">
                <caption className="sr-only">{t('nav.items.profitLoss')}</caption>
                <thead className="border-b border-border bg-surface text-caption font-semibold uppercase tracking-wide text-muted">
                  <tr>
                    <th scope="col" className={cn(cell, 'text-start')}>
                      <span className="sr-only">{t('reports.export.item')}</span>
                    </th>
                    {branchCols.map((b) => (
                      <th key={b.branchId} scope="col" className={cn(cell, 'hidden whitespace-nowrap text-end lg:table-cell')}>
                        <span className="inline-flex items-center gap-1.5 normal-case">
                          <BranchDot colorClass={branchColorClass(b.branchId, frame.branches)} />
                          {b.branchName}
                        </span>
                      </th>
                    ))}
                    <th scope="col" className={cn(cell, 'whitespace-nowrap text-end')}>
                      {branchCols.length ? t('reports.total') : t('reports.export.thisPeriod')}
                    </th>
                    {ct && (
                      <>
                        <th scope="col" className={cn(cell, 'hidden whitespace-nowrap text-end sm:table-cell')}>
                          <span className="normal-case">{compareLabel}</span>
                        </th>
                        <th scope="col" className={cn(cell, 'text-end')}>
                          {t('reports.change')}
                        </th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line) =>
                    line.kind === 'header' ? (
                      <tr key={line.key} className={rowClass(line)}>
                        <th scope="rowgroup" colSpan={2 + branchCols.length + (ct ? 2 : 0)} className={cn(cell, 'pt-4 text-start')}>
                          {t('reports.pl.expensesHeader')}
                        </th>
                      </tr>
                    ) : (
                      <tr key={line.key} className={rowClass(line)}>
                        <th scope="row" className={cn(cell, 'text-start font-[inherit] sm:min-w-[10rem]', line.indent && 'ps-8 font-normal text-muted')}>
                          {label(line)}
                          {line.margin && (
                            <span className="block text-caption font-normal text-muted">
                              {t('reports.kpi.margin', { pct: formatPct(line.margin(total)) })}
                            </span>
                          )}
                        </th>
                        {branchCols.map((b) => (
                          <td key={b.branchId} className={cn(cell, 'money hidden text-end lg:table-cell')}>
                            {amount(line, b)}
                          </td>
                        ))}
                        <td className={cn(cell, 'money text-end', line.kind === 'total' && (total.netProfit < 0 ? 'text-danger' : 'text-success'))}>
                          {amount(line, total)}
                        </td>
                        {ct && (
                          <>
                            <td className={cn(cell, 'money hidden text-end text-muted sm:table-cell')}>{amount(line, ct)}</td>
                            <td className={cn(cell, 'text-end')}>
                              <ChangeText
                                pct={changePct(line.get(total), line.get(ct))}
                                goodWhenUp={line.goodWhenUp ?? true}
                                empty={<span className="text-caption text-muted">–</span>}
                              />
                            </td>
                          </>
                        )}
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Narrow screens: the per-branch columns become cards */}
          {branchCols.length > 0 && (
            <section aria-label={t('reports.pl.byBranch')} className="lg:hidden">
              <h2 className="mb-2 text-body font-semibold text-fg">{t('reports.pl.byBranch')}</h2>
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {branchCols.map((b) => (
                  <li key={b.branchId} className="rounded-lg border border-border bg-surface-raised p-3">
                    <p className="flex items-center gap-2 font-semibold text-fg">
                      <BranchDot colorClass={branchColorClass(b.branchId, frame.branches)} />
                      {b.branchName}
                    </p>
                    <dl className="mt-1 grid grid-cols-3 gap-2 text-body-sm">
                      {['netSales', 'grossProfit', 'netProfit'].map((k) => (
                        <div key={k} className="min-w-0">
                          <dt className="text-caption text-muted">{t(`reports.pl.${k}`)}</dt>
                          <dd className={cn('money truncate', k === 'netProfit' && b.netProfit < 0 ? 'text-danger' : 'text-fg')}>
                            {fmtCurr(b[k], 0)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </ReportFrame>
  );
}
