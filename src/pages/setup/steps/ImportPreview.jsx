import { useTranslation } from 'react-i18next';
import { Badge, cn } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';

/** The checked rows: each one either ready or with its problems in plain words. */
export default function ImportPreview({ rows }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const money = (n) => (Number.isFinite(n) ? fmtCurr(n, 0) : '—');

  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full min-w-[40rem] text-start text-body-sm">
        <thead className="bg-surface text-caption text-muted">
          <tr>
            <th scope="col" className="px-3 py-2 text-start font-semibold">{t('setup.import.row')}</th>
            <th scope="col" className="px-3 py-2 text-start font-semibold">{t('setup.import.columns.name')}</th>
            <th scope="col" className="px-3 py-2 text-start font-semibold">{t('setup.import.columns.category')}</th>
            <th scope="col" className="px-3 py-2 text-start font-semibold">{t('setup.import.columns.unit')}</th>
            <th scope="col" className="px-3 py-2 text-end font-semibold">{t('setup.import.columns.costPrice')}</th>
            <th scope="col" className="px-3 py-2 text-end font-semibold">{t('setup.import.columns.sellingPrice')}</th>
            <th scope="col" className="px-3 py-2 text-start font-semibold">{t('setup.import.check')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((r) => {
            const bad = r.errors.length > 0;
            return (
              <tr key={r.line} className={cn(bad && 'bg-danger/5')}>
                <td className="money px-3 py-2 text-muted">{r.line}</td>
                <td className="px-3 py-2 font-medium text-fg">{r.values.name || '—'}</td>
                <td className="px-3 py-2 text-fg">{r.values.category || '—'}</td>
                <td className="px-3 py-2 text-fg">{r.values.unit ? t(`setup.units.${r.values.unit}`) : '—'}</td>
                <td className="money px-3 py-2 text-end text-fg">{money(r.values.costPrice)}</td>
                <td className="money px-3 py-2 text-end text-fg">{money(r.values.sellingPrice)}</td>
                <td className="px-3 py-2">
                  {bad ? (
                    <ul className="space-y-0.5 text-caption text-danger">
                      {r.errors.map((e) => (
                        <li key={e.key}>{t(e.key, e.values)}</li>
                      ))}
                    </ul>
                  ) : (
                    <Badge variant="success">{t('setup.import.ready')}</Badge>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
