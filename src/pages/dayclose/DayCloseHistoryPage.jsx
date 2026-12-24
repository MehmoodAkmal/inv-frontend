import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  BranchDot,
  BranchPicker,
  Button,
  Card,
  EmptyState,
  PageHeader,
  branchColorClass,
  buttonVariants,
  cn,
  todayKarachi,
} from '../../design-system';
import ListSkeleton from '../stock/parts/ListSkeleton';
import { useBranchCount, useBranchSelection } from '../../navigation/branchSelection';
import { useDayCloseAccess } from './useDayCloseAccess';
import { monthQuery } from './dayCloseQueries';
import DayCloseSubnav from './DayCloseSubnav';
import DifferenceText from './DifferenceText';
import OpeningDifference from './OpeningDifference';
import CloseStatusBadge from './CloseStatusBadge';
import {
  closeStatus,
  differenceOf,
  formatDay,
  formatMonth,
  historyDays,
  lateChangesOf,
  monthOf,
  monthTotals,
  shiftMonth,
  openingDifferenceOf,
} from './dayCloseUtils';
import { useMoney } from './useMoney';

function Total({ label, value, tone }) {
  return (
    <Card className="p-4">
      <p className="text-body-sm font-medium text-muted">{label}</p>
      <p className={cn('money mt-1 text-title-sm font-bold', tone ?? 'text-fg')}>{value}</p>
    </Card>
  );
}

/**
 * Day close history (owner / manager): one month, day by day. Closed days
 * show their difference; days with sales that were never closed stand out.
 * A close changed after it was saved (lateChanges) gets a marker.
 */
export default function DayCloseHistoryPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const money = useMoney();
  const access = useDayCloseAccess();
  const { selectedBranchId, setSelectedBranchId } = useBranchSelection();
  const { isMultiBranch, isLoading: branchesLoading } = useBranchCount();
  const [params, setParams] = useSearchParams();
  const thisMonth = monthOf(todayKarachi());
  const urlMonth = params.get('month');
  const month = urlMonth && /^\d{4}-\d{2}$/.test(urlMonth) && urlMonth <= thisMonth ? urlMonth : thisMonth;
  // Owner: the top-bar branch ('all' shows every branch); staff: their own
  const branchId = access.isOwner ? selectedBranchId : access.defaultBranchId;
  const allBranches = access.isOwner && branchId === 'all';

  const q = useQuery(monthQuery(branchId, month));
  const totals = monthTotals(q.data);
  const days = historyDays(q.data);

  const setMonth = (m) =>
    setParams(
      (p) => {
        if (m === thisMonth) p.delete('month');
        else p.set('month', m);
        return p;
      },
      { replace: true }
    );

  const branchLabel = (id, name) => (
    <span className="inline-flex items-center gap-1.5 text-caption text-muted">
      <BranchDot colorClass={branchColorClass(id, access.branches)} />
      {name || access.branchName(id)}
    </span>
  );

  let body;
  if (q.isLoading) body = <ListSkeleton rows={6} />;
  else if (q.isError) {
    body = (
      <EmptyState
        title={t('dayClose.errors.loadTitle')}
        message={t('dayClose.errors.load')}
        action={{ label: t('dayClose.errors.retry'), onClick: () => q.refetch() }}
      />
    );
  } else if (days.length === 0) {
    body = (
      <EmptyState
        title={t('dayClose.history.emptyTitle')}
        message={t('dayClose.history.empty')}
        action={
          <Link to="/day-close" className={buttonVariants({ variant: 'primary' })}>
            {t('nav.items.dayClose')}
          </Link>
        }
      />
    );
  } else {
    body = (
      <ol className="flex flex-col gap-2" data-testid="history-days">
        {days.map((day) => (
          <li key={day.date}>
            <Card className={cn('overflow-hidden', day.unclosed.length > 0 && (day.unclosed.some((u) => u.rejected) ? 'border-danger/60' : 'border-warning/60'))}>
              <div className="flex items-center gap-3 border-b border-border bg-fg/[0.02] px-4 py-2">
                <span className="text-body-sm font-semibold text-fg">
                  {formatDay(day.date, lang, { weekday: 'short', day: 'numeric', month: 'short' })}
                </span>
              </div>
              <ul className="divide-y divide-border">
                {day.closes.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
                    <span className="min-w-0 flex-1">
                      {allBranches && <span className="block">{branchLabel(c.branchId, c.branchName)}</span>}
                      <span className="block text-body-sm text-fg">
                        {t('dayClose.history.closedLine', { expected: money(c.expectedCash), counted: money(c.countedCash) })}
                      </span>
                      {c.handedOver != null && (
                        <span className="block text-caption font-medium text-fg" data-testid="history-handover">
                          {t('dayClose.history.handedOverLine', { amount: money(c.handedOver), left: money(c.leftInDrawer) })}
                        </span>
                      )}
                      {c.note && <span className="block truncate text-caption text-muted">{c.note}</span>}
                    </span>
                    <span className="flex flex-col items-end gap-1">
                      <DifferenceText diff={differenceOf(c)} className="text-body-sm" />
                      {closeStatus(c) === 'pending' && <CloseStatusBadge close={c} />}
                      {lateChangesOf(c) && (
                        <span
                          className="inline-flex items-center rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-caption font-medium text-warning"
                          data-testid="history-late-changes"
                        >
                          {t('dayClose.lateChanges.marker', { count: lateChangesOf(c).count })}
                        </span>
                      )}
                    </span>
                    {/* The count can be right while the day started with less than was left */}
                    {!['exact', undefined].includes(openingDifferenceOf(c)?.kind) && <OpeningDifference close={c} className="w-full" />}
                  </li>
                ))}
                {day.unclosed.map((u) => (
                  <li
                    key={u.branchId}
                    className={cn('flex flex-wrap items-center gap-3 px-4 py-3', u.rejected ? 'bg-danger/10' : 'bg-warning/10')}
                  >
                    <span className="min-w-0 flex-1">
                      {allBranches && <span className="block">{branchLabel(u.branchId, u.branchName)}</span>}
                      {u.rejected ? (
                        <>
                          <span className="block text-body-sm font-semibold text-danger" data-testid="history-sent-back">
                            {t('dayClose.history.sentBack')}
                          </span>
                          {u.rejectReason && <span className="block truncate text-caption text-muted">{u.rejectReason}</span>}
                        </>
                      ) : (
                        <span className="block text-body-sm font-semibold text-warning">
                          {t('dayClose.history.notClosed', { count: u.saleCount ?? 0 })}
                        </span>
                      )}
                    </span>
                    <Link
                      to={`/day-close?branch=${u.branchId}&date=${u.date}`}
                      className={buttonVariants({ variant: 'secondary', size: 'sm' })}
                    >
                      {u.rejected ? t('dayClose.unclosed.closeAgain') : t('dayClose.unclosed.close')}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          </li>
        ))}
      </ol>
    );
  }

  return (
    <div className="mx-auto max-w-[1100px]">
      <DayCloseSubnav />
      <PageHeader
        title={t('dayClose.history.title')}
        description={t('dayClose.history.description')}
        branch={
          <BranchPicker
            role={access.isOwner ? 'admin' : access.user?.role}
            branches={access.branches}
            value={selectedBranchId}
            onChange={setSelectedBranchId}
            branchName={access.ownBranch?.name}
            branchId={access.ownBranch?.id}
            multiBranch={isMultiBranch}
            loading={branchesLoading}
            className="sm:w-56"
          />
        }
      />

      <div className="mb-4 flex items-center justify-between gap-2">
        <Button variant="secondary" size="sm" onClick={() => setMonth(shiftMonth(month, -1))}>
          <span aria-hidden="true" className="rtl:rotate-180">←</span>
          {t('dayClose.history.prevMonth')}
        </Button>
        <h2 className="text-body font-semibold text-fg" aria-live="polite">
          {formatMonth(month, lang)}
        </h2>
        <Button variant="secondary" size="sm" disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))}>
          {t('dayClose.history.nextMonth')}
          <span aria-hidden="true" className="rtl:rotate-180">→</span>
        </Button>
      </div>

      {!q.isLoading && !q.isError && (
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4" data-testid="history-totals">
          <Total label={t('dayClose.history.closedDays')} value={totals.closedCount} />
          <Total label={t('dayClose.history.totalShort')} value={money(totals.short)} tone={totals.short ? 'text-danger' : undefined} />
          <Total label={t('dayClose.history.totalExtra')} value={money(totals.extra)} tone={totals.extra ? 'text-warning' : undefined} />
          <Total
            label={t('dayClose.history.notClosedDays')}
            value={totals.unclosedCount}
            tone={totals.unclosedCount ? 'text-warning' : undefined}
          />
        </div>
      )}

      {body}
    </div>
  );
}
