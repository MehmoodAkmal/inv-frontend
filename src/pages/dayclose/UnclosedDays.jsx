import { useTranslation } from 'react-i18next';
import { Badge, Button, Card, CardHeader, Skeleton, cn } from '../../design-system';
import { formatDay } from './dayCloseUtils';

/**
 * Past days with sales that are still not closed, each with a "Close" button.
 * Days the owner sent back say "Sent back" (with the reason) and close again;
 * closes waiting for the owner's OK are listed after them with "Waiting for owner".
 */
export default function UnclosedDays({ unclosed, pending = [], loading, branchId, date, onDate }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const isSelected = (d) => d.date === date && String(d.branchId) === String(branchId);
  const dayText = (d) => formatDay(d.date, lang, { weekday: 'short', day: 'numeric', month: 'short' });
  const empty = unclosed.length === 0 && pending.length === 0;

  return (
    <Card>
      <CardHeader title={t('dayClose.unclosed.title')} description={t('dayClose.unclosed.hint')} />
      {loading ? (
        <div className="space-y-2 p-4">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      ) : empty ? (
        <p className="p-4 text-body-sm text-muted">{t('dayClose.unclosed.none')}</p>
      ) : (
        <ul className="divide-y divide-border" data-testid="unclosed-days">
          {unclosed.map((d) => {
            const selected = isSelected(d);
            return (
              <li
                key={`${d.branchId}|${d.date}`}
                className={cn('flex items-center gap-3 px-4 py-2', selected && 'bg-primary/5')}
              >
                <span aria-hidden="true" className={cn('h-2.5 w-2.5 shrink-0 rounded-full', d.rejected ? 'bg-danger' : 'bg-warning')} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5 text-body-sm font-semibold text-fg">
                    {dayText(d)}
                    {d.rejected && <Badge variant="danger">{t('dayClose.status.sentBack')}</Badge>}
                  </span>
                  <span className="block truncate text-caption text-muted">
                    {d.rejected && d.rejectReason ? d.rejectReason : t('dayClose.unclosed.sales', { count: d.saleCount ?? 0 })}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant={selected ? 'primary' : 'secondary'}
                  aria-label={t('dayClose.unclosed.closeDay', { day: formatDay(d.date, lang) })}
                  onClick={() => onDate(d.date)}
                >
                  {d.rejected ? t('dayClose.unclosed.closeAgain') : t('dayClose.unclosed.close')}
                </Button>
              </li>
            );
          })}
          {pending.map((c) => {
            const selected = isSelected(c);
            return (
              <li
                key={`pending|${c.branchId}|${c.date}`}
                className={cn('flex items-center gap-3 px-4 py-2', selected && 'bg-primary/5')}
                data-testid="pending-day"
              >
                <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full bg-info" />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5 text-body-sm font-semibold text-fg">
                    {dayText(c)}
                    <Badge variant="warning">{t('dayClose.status.pending')}</Badge>
                  </span>
                </span>
                <Button
                  size="sm"
                  variant={selected ? 'primary' : 'secondary'}
                  aria-label={t('dayClose.unclosed.viewDay', { day: formatDay(c.date, lang) })}
                  onClick={() => onDate(c.date)}
                >
                  {t('dayClose.unclosed.view')}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
