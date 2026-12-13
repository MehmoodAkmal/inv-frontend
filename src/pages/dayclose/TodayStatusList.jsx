import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Badge, Card, CardHeader, Skeleton, cn } from '../../design-system';
import { monthQuery } from './dayCloseQueries';
import CloseStatusBadge from './CloseStatusBadge';

// Other branches close from their own devices: refresh within a minute.
const TODAY_FRESH_MS = 60_000;

const DOTS = {
  open: 'bg-warning',
  quiet: 'bg-border',
  pending: 'bg-info',
  approved: 'bg-success',
  rejected: 'bg-danger',
};

/** Which look a todayStatus row gets: open with sales, open without sales, or the close's status. */
function kindOf(row) {
  if (row.status === 'pending' || row.status === 'approved' || row.status === 'rejected') return row.status;
  return Number(row.saleCount) > 0 ? 'open' : 'quiet';
}

/**
 * Where every branch stands today: not closed (with its sales), no sales
 * yet, waiting for the owner, approved or sent back. Tapping a branch opens
 * its day. For owners of shops with 2+ branches (the page decides).
 * month: this month ("YYYY-MM"); the server only fills todayStatus for it.
 */
export default function TodayStatusList({ month, branchId, onBranch }) {
  const { t } = useTranslation();
  const query = useQuery(monthQuery('all', month, { staleTime: TODAY_FRESH_MS }));
  const rows = query.data?.todayStatus;

  if (query.isLoading) {
    return (
      <Card data-testid="today-status">
        <CardHeader title={t('dayClose.today.title')} />
        <div className="space-y-2 p-4">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      </Card>
    );
  }
  // Older servers don't send todayStatus: show nothing rather than guess.
  if (!Array.isArray(rows) || rows.length === 0) return null;

  return (
    <Card data-testid="today-status">
      <CardHeader title={t('dayClose.today.title')} description={t('dayClose.today.hint')} />
      <ul className="divide-y divide-border">
        {rows.map((row) => {
          const id = String(row.branchId);
          const kind = kindOf(row);
          const selected = id === String(branchId);
          const sales = Number(row.saleCount) || 0;
          const caption =
            kind === 'quiet'
              ? null
              : kind === 'rejected' && row.rejectReason
                ? row.rejectReason
                : sales > 0
                  ? t('dayClose.today.sales', { count: sales })
                  : null;
          return (
            <li key={id}>
              <button
                type="button"
                onClick={() => onBranch(id)}
                aria-current={selected ? 'true' : undefined}
                className={cn(
                  'flex min-h-11 w-full items-center gap-3 px-4 py-2 text-start transition-colors hover:bg-fg/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                  selected && 'bg-primary/5'
                )}
              >
                <span aria-hidden="true" className={cn('h-2.5 w-2.5 shrink-0 rounded-full', DOTS[kind])} />
                <span className="min-w-0 flex-1">
                  <span className={cn('block truncate text-body-sm font-semibold', kind === 'quiet' ? 'text-muted' : 'text-fg')}>
                    {row.branchName}
                  </span>
                  {caption && <span className="block truncate text-caption text-muted">{caption}</span>}
                </span>
                {kind === 'open' && <Badge variant="warning">{t('dayClose.today.notClosed')}</Badge>}
                {kind === 'quiet' && <span className="text-caption text-muted">{t('dayClose.today.noSales')}</span>}
                {(kind === 'pending' || kind === 'approved' || kind === 'rejected') && (
                  <CloseStatusBadge close={{ status: kind }} />
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
