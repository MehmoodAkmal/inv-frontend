import { useTranslation } from 'react-i18next';
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardHeader, EmptyState, Skeleton } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import { useChartColors } from '../parts/useChartColors';
import ReportIcon from '../parts/ReportIcon';

const shortMoney = (v) => {
  const n = Math.abs(v);
  const s = n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(Math.round(n));
  return v < 0 ? `-${s}` : s;
};

/**
 * Net sales as bars and gross profit as a line over the period (by day or by
 * month). Colours come from the theme tokens. The compare total is noted below.
 */
export default function SalesChart({ series = [], unit = 'day', showProfit, compareTotal, compareLabel, loading }) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const colors = useChartColors(['primary', 'success', 'border', 'text-muted', 'surface-raised', 'text']);
  const rtl = i18n.dir() === 'rtl';
  const locale = i18n.language === 'ur' ? 'ur-PK' : 'en-GB';
  const total = series.reduce((s, p) => s + (Number(p.netSales) || 0), 0);
  const empty = !series.some((p) => p.netSales || p.saleCount);

  const tick = (iso) => {
    const [y, m, d] = String(iso).split('-').map(Number);
    const date = new Date(y, (m || 1) - 1, d || 1);
    return unit === 'month'
      ? new Intl.DateTimeFormat(locale, { month: 'short' }).format(date)
      : new Intl.DateTimeFormat(locale, { day: 'numeric', month: series.length <= 7 ? 'short' : undefined }).format(date);
  };
  const fullDate = (iso) => {
    const [y, m, d] = String(iso).split('-').map(Number);
    const opts = unit === 'month' ? { month: 'long', year: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short' };
    return new Intl.DateTimeFormat(locale, opts).format(new Date(y, (m || 1) - 1, d || 1));
  };

  return (
    <Card>
      <CardHeader
        title={showProfit ? t('reports.summary.chartTitle') : t('reports.summary.chartTitleSales')}
        description={unit === 'month' ? t('reports.summary.byMonth') : t('reports.summary.byDay')}
        action={!loading && <span className="money text-body-sm font-semibold text-fg">{fmtCurr(total, 0)}</span>}
      />
      <div className="p-4">
        {loading ? (
          <Skeleton className="h-64 w-full" />
        ) : empty ? (
          <EmptyState
            icon={<ReportIcon name="summary" />}
            title={t('reports.empty.noSales')}
            message={t('reports.empty.noSalesDetail')}
            className="border-0 py-8"
          />
        ) : (
          <div className="h-64" role="img" aria-label={t('reports.summary.chartLabel', { total: fmtCurr(total, 0) })}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
                <CartesianGrid vertical={false} stroke={colors.border} />
                <XAxis
                  dataKey="date"
                  tickFormatter={tick}
                  reversed={rtl}
                  tick={{ fill: colors['text-muted'], fontSize: 12 }}
                  axisLine={{ stroke: colors.border }}
                  tickLine={false}
                  minTickGap={8}
                />
                <YAxis
                  orientation={rtl ? 'right' : 'left'}
                  tickFormatter={shortMoney}
                  tick={{ fill: colors['text-muted'], fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  width={48}
                />
                <Tooltip
                  cursor={{ fill: colors.read('primary', 0.08) }}
                  labelFormatter={fullDate}
                  formatter={(value, name) => [fmtCurr(value, 0), name]}
                  contentStyle={{
                    background: colors['surface-raised'],
                    border: `1px solid ${colors.border}`,
                    borderRadius: 8,
                    color: colors.text,
                    fontSize: 13,
                  }}
                />
                <Bar dataKey="netSales" name={t('reports.figures.netSales')} fill={colors.primary} radius={[4, 4, 0, 0]} maxBarSize={32} />
                {showProfit && (
                  <Line
                    dataKey="grossProfit"
                    name={t('reports.figures.grossProfit')}
                    stroke={colors.success}
                    strokeWidth={2}
                    dot={false}
                    type="linear"
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
        {!loading && (
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-muted">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-primary" aria-hidden="true" />
              {t('reports.figures.netSales')}
            </span>
            {showProfit && (
              <span className="flex items-center gap-1.5">
                <span className="h-0.5 w-3 rounded bg-success" aria-hidden="true" />
                {t('reports.figures.grossProfit')}
              </span>
            )}
            {typeof compareTotal === 'number' && compareLabel && (
              <span className="ms-auto">
                {t('reports.summary.compareTotal', { label: compareLabel, amount: fmtCurr(compareTotal, 0) })}
              </span>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
