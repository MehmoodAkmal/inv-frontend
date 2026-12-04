import { useTranslation } from 'react-i18next';
import { Button, Card, CardHeader, Skeleton, cn } from '../../design-system';
import { formatDay } from './dayCloseUtils';

/** Past days with sales that are still not closed, each with a "Close" button. */
export default function UnclosedDays({ unclosed, loading, branchId, date, onDate }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  return (
    <Card>
      <CardHeader title={t('dayClose.unclosed.title')} description={t('dayClose.unclosed.hint')} />
      {loading ? (
        <div className="space-y-2 p-4">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      ) : unclosed.length === 0 ? (
        <p className="p-4 text-body-sm text-muted">{t('dayClose.unclosed.none')}</p>
      ) : (
        <ul className="divide-y divide-border" data-testid="unclosed-days">
          {unclosed.map((d) => {
            const selected = d.date === date && String(d.branchId) === String(branchId);
            return (
              <li
                key={`${d.branchId}|${d.date}`}
                className={cn('flex items-center gap-3 px-4 py-2', selected && 'bg-primary/5')}
              >
                <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full bg-warning" />
                <span className="min-w-0 flex-1">
                  <span className="block text-body-sm font-semibold text-fg">
                    {formatDay(d.date, lang, { weekday: 'short', day: 'numeric', month: 'short' })}
                  </span>
                  <span className="block text-caption text-muted">
                    {t('dayClose.unclosed.sales', { count: d.saleCount ?? 0 })}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant={selected ? 'primary' : 'secondary'}
                  aria-label={t('dayClose.unclosed.closeDay', { day: formatDay(d.date, lang) })}
                  onClick={() => onDate(d.date)}
                >
                  {t('dayClose.unclosed.close')}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
