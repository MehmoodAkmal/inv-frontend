import { useTranslation } from 'react-i18next';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BranchDot, Card, CardHeader, branchColorClass, branchColorIndex } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import { useChartColors } from '../parts/useChartColors';
import { formatNumber } from '../reportUtils';

const shortMoney = (v) => (Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : Math.abs(v) >= 1e3 ? `${Math.round(v / 1e3)}k` : String(v));

/** Stock value (at cost) per branch as bars in each branch's colour, with units. */
export default function StockValueChart({ rows = [], branches = [] }) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const colors = useChartColors(['border', 'text-muted', 'surface-raised', 'text', 'primary']);
  const rtl = i18n.dir() === 'rtl';
  const data = rows.map((r) => ({ ...r, fill: colors.read(`branch-${branchColorIndex(r.branchId, branches) + 1}`) }));

  return (
    <Card>
      <CardHeader title={t('reports.stock.valueByBranch')} description={t('reports.stock.nowNote')} />
      <div className="p-4">
        <div className="h-56" role="img" aria-label={t('reports.stock.valueByBranch')}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
              <CartesianGrid vertical={false} stroke={colors.border} />
              <XAxis dataKey="branchName" reversed={rtl} tick={{ fill: colors['text-muted'], fontSize: 12 }} axisLine={{ stroke: colors.border }} tickLine={false} />
              <YAxis orientation={rtl ? 'right' : 'left'} tickFormatter={shortMoney} tick={{ fill: colors['text-muted'], fontSize: 12 }} axisLine={false} tickLine={false} width={48} />
              <Tooltip
                cursor={{ fill: colors.read('primary', 0.08) }}
                formatter={(value) => [fmtCurr(value, 0), t('reports.stock.value')]}
                contentStyle={{ background: colors['surface-raised'], border: `1px solid ${colors.border}`, borderRadius: 8, color: colors.text, fontSize: 13 }}
              />
              <Bar dataKey="stockValue" radius={[4, 4, 0, 0]} maxBarSize={56}>
                {data.map((r) => (
                  <Cell key={r.branchId} fill={r.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-caption text-muted">
          {rows.map((r) => (
            <li key={r.branchId} className="flex items-center gap-1.5">
              <BranchDot colorClass={branchColorClass(r.branchId, branches)} />
              <span className="text-fg">{r.branchName}</span>
              <span className="money">{fmtCurr(r.stockValue, 0)}</span>
              <span>· {t('reports.stock.unitsCount', { count: r.units, formatted: formatNumber(r.units) })}</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
