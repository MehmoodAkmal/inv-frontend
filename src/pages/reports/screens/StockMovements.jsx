import { useTranslation } from 'react-i18next';
import { Card, CardHeader, cn } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import ChangeText from '../parts/ChangeText';
import { changePct, formatNumber } from '../reportUtils';
import { movementLines } from '../reportData';

/** What moved in the period: bought, sold, returned, transferred, corrected. */
export default function StockMovements({ movements, compareMovements, compareLabel }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const lines = movementLines(movements, compareMovements);
  const label = (l) => (l.reason ? t(`adjustments.reasons.${l.reason}`, { defaultValue: l.reason }) : t(`reports.stock.moves.${l.key}`));
  const qty = (l, x) => {
    const v = l.get(x) ?? 0;
    return l.signed && v > 0 ? `+${formatNumber(v)}` : l.signed && v < 0 ? `−${formatNumber(-v)}` : formatNumber(v);
  };
  const cell = 'px-3 py-2 sm:px-4';
  const cmp = Boolean(compareMovements);

  return (
    <Card>
      <CardHeader title={t('reports.stock.movementsTitle')} description={t('reports.stock.movementsHint')} />
      <div className="overflow-x-auto">
        <table className="w-full text-body-sm">
          <caption className="sr-only">{t('reports.stock.movementsTitle')}</caption>
          <thead className="border-b border-border bg-surface text-caption font-semibold uppercase tracking-wide text-muted">
            <tr>
              <th scope="col" className={cn(cell, 'text-start')}>
                <span className="sr-only">{t('reports.export.item')}</span>
              </th>
              <th scope="col" className={cn(cell, 'text-end')}>
                {t('reports.stock.units')}
              </th>
              {cmp && (
                <>
                  <th scope="col" className={cn(cell, 'hidden text-end sm:table-cell')}>
                    <span className="normal-case">{compareLabel}</span>
                  </th>
                  <th scope="col" className={cn(cell, 'text-end')}>
                    {t('reports.change')}
                  </th>
                </>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {lines.map((l) => (
              <tr key={l.key}>
                <th scope="row" className={cn(cell, 'text-start font-medium text-fg', l.indent && 'ps-8 font-normal text-muted')}>
                  {label(l)}
                  {l.value && (l.value(movements) ?? 0) > 0 && (
                    <span className="ms-2 text-caption font-normal text-muted">{fmtCurr(l.value(movements), 0)}</span>
                  )}
                </th>
                <td className={cn(cell, 'money text-end text-fg')}>{qty(l, movements)}</td>
                {cmp && (
                  <>
                    <td className={cn(cell, 'money hidden text-end text-muted sm:table-cell')}>{qty(l, compareMovements)}</td>
                    <td className={cn(cell, 'text-end')}>
                      <ChangeText
                        pct={l.signed ? null : changePct(l.get(movements), l.get(compareMovements))}
                        goodWhenUp={l.goodWhenUp}
                        empty={<span className="text-caption text-muted">–</span>}
                      />
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
