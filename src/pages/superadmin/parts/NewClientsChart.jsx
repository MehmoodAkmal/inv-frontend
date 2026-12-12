import { useTranslation } from 'react-i18next';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Skeleton } from '../../../design-system';
import { useChartColors } from '../../reports/parts/useChartColors';

const parts = (iso) => {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(Date.UTC(y || 1970, (m || 1) - 1, d || 1));
};

/**
 * New clients per day as bars. data: [{ date: 'YYYY-MM-DD', count }].
 * Colours come from the theme tokens; the chart always reads left to right.
 */
export default function NewClientsChart({ data = [], loading, height = 'h-56' }) {
  const { t, i18n } = useTranslation();
  const colors = useChartColors(['primary', 'border', 'text-muted', 'surface-raised', 'text']);
  const locale = i18n.language === 'ur' ? 'ur-PK' : 'en-GB';
  const total = data.reduce((sum, d) => sum + (Number(d.count) || 0), 0);

  const tick = (iso) =>
    new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(parts(iso));
  const fullDate = (iso) =>
    new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(parts(iso));

  if (loading) return <Skeleton className={`${height} w-full`} />;

  return (
    <div
      dir="ltr"
      className={height}
      role="img"
      aria-label={`${t('platform.newClients.chartLabel')}: ${total}`}
      data-testid="new-clients-chart"
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={colors.border} />
          <XAxis
            dataKey="date"
            tickFormatter={tick}
            tick={{ fill: colors['text-muted'], fontSize: 12 }}
            axisLine={{ stroke: colors.border }}
            tickLine={false}
            minTickGap={12}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fill: colors['text-muted'], fontSize: 12 }}
            axisLine={false}
            tickLine={false}
            width={32}
          />
          <Tooltip
            cursor={{ fill: colors.read('primary', 0.08) }}
            labelFormatter={fullDate}
            formatter={(value) => [value, t('platform.newClients.tooltip')]}
            contentStyle={{
              background: colors['surface-raised'],
              border: `1px solid ${colors.border}`,
              borderRadius: 8,
              color: colors.text,
              fontSize: 13,
            }}
          />
          {/* No animation: a re-render during the grow animation (e.g. when other
              page data arrives) could leave bars stuck part way */}
          <Bar
            dataKey="count"
            fill={colors.primary}
            radius={[4, 4, 0, 0]}
            maxBarSize={24}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
