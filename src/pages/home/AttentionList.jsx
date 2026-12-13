import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Card, Skeleton, cn, buttonVariants } from '../../design-system';
import { useCurrency } from '../../utils/currency';
import { monthLabel } from '../reports/reportUtils';
import { formatDay } from '../dayclose/dayCloseUtils';

const TONES = {
  danger: 'bg-danger',
  warning: 'bg-warning',
  info: 'bg-info',
};

/**
 * Title and detail of the "sales to review" row. summary: reviewQueueSummary()
 * (a plain number, from older code, reads as short-stock offline sales).
 * - only stock reasons: "N offline sales sold more than was in stock"
 *   ("offline" only when every one of them was offline)
 * - only day closed:    "N sales came in after the day was closed"
 * - both, or counts by reason unknown: "N sales need your review"
 */
function reviewRow(summary, t) {
  const s = typeof summary === 'number' ? { total: summary, exact: true, stock: summary, late: 0, stockAllOffline: true } : summary;
  const count = Number(s?.total) || 0;
  if (count <= 0) return null;
  if (s.exact && s.late === 0 && s.stock > 0) {
    return {
      title: t(s.stockAllOffline ? 'home.attention.salesReview' : 'home.attention.salesReviewStock', { count }),
      detail: t('home.attention.salesReviewDetail'),
    };
  }
  if (s.exact && s.stock === 0 && s.late > 0) {
    return { title: t('home.attention.salesReviewLate', { count }), detail: t('home.attention.salesReviewLateDetail') };
  }
  return {
    title: t('home.attention.salesReviewAny', { count }),
    detail:
      s.exact && s.stock > 0 && s.late > 0
        ? t('home.attention.salesReviewMixed', { stock: s.stock, late: s.late })
        : t('home.attention.salesReviewAnyDetail'),
  };
}

function Row({ tone, title, detail, actionLabel, to }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span aria-hidden="true" className={cn('h-2.5 w-2.5 shrink-0 rounded-full', TONES[tone])} />
      <div className="min-w-0 flex-1">
        <p className="text-body-sm font-semibold text-fg">{title}</p>
        {detail && <p className="truncate text-caption text-muted">{detail}</p>}
      </div>
      <Link to={to} className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
        {actionLabel}
      </Link>
    </li>
  );
}

/**
 * The owner's to-do list for today, most urgent first. Only things that need a
 * decision appear here; when nothing does, it says so plainly.
 */
export default function AttentionList({
  lowStock,
  dues,
  summary,
  branchesToday,
  incoming,
  pendingAdjustments,
  pendingCounts,
  monthClose,
  salesToReview,
  unclosedDays,
  pendingDayCloses,
  isOwner,
  loading,
}) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const rows = [];

  // Stock sent by another branch that still has to be booked in
  if (incoming?.count > 0) {
    const first = incoming.first;
    rows.push({
      key: 'incoming',
      tone: 'info',
      title: t('home.attention.incoming', { count: incoming.count }),
      detail: first
        ? t('home.attention.incomingDetail', {
            number: first.transferNumber,
            from: first.fromBranchId?.name ?? '',
            to: first.toBranchId?.name ?? '',
          })
        : null,
      actionLabel: t('home.attention.receive'),
      to: '/stock/transfers',
    });
  }

  // Sales waiting for review, worded by why they wait
  const review = reviewRow(salesToReview, t);
  if (review) {
    rows.push({ key: 'salesReview', tone: 'warning', ...review, actionLabel: t('home.attention.review'), to: '/sales/review' });
  }

  // Days with sales in the last week whose cash drawer was never counted
  const unclosed = Array.isArray(unclosedDays) ? unclosedDays : [];
  if (unclosed.length > 0) {
    const first = unclosed[0];
    const multiBranch = new Set(unclosed.map((d) => d.branchId)).size > 1;
    const days = unclosed
      .slice(0, 3)
      .map((d) => [multiBranch ? d.branchName : null, formatDay(d.date, i18n.language, { weekday: 'short', day: 'numeric', month: 'short' })].filter(Boolean).join(' · '))
      .join(', ');
    rows.push({
      key: 'dayClose',
      tone: 'warning',
      title: t('home.attention.dayClose', { count: unclosed.length }),
      detail: unclosed.length > 3 ? t('home.attention.dayCloseMore', { days, count: unclosed.length - 3 }) : days,
      actionLabel: t('home.attention.closeDay'),
      to: `/day-close?branch=${first.branchId}&date=${first.date}`,
    });
  }

  // Owner approvals: day closes by a manager / cashier, oldest first
  const waitingCloses = isOwner && Array.isArray(pendingDayCloses) ? pendingDayCloses : [];
  if (waitingCloses.length > 0) {
    const oldest = [...waitingCloses].sort((a, b) => String(a.date).localeCompare(String(b.date)))[0];
    const oldestBranch = String(oldest.branchId?._id ?? oldest.branchId ?? '');
    const branchName = oldest.branchName ?? oldest.branchId?.name ?? '';
    rows.push({
      key: 'dayClosePending',
      tone: 'warning',
      title: t('home.attention.dayClosePending', { count: waitingCloses.length }),
      detail: t('home.attention.dayClosePendingDetail', {
        day: [branchName, formatDay(oldest.date, i18n.language, { weekday: 'short', day: 'numeric', month: 'short' })]
          .filter(Boolean)
          .join(' · '),
      }),
      actionLabel: t('home.attention.check'),
      to: `/day-close?branch=${oldestBranch}&date=${oldest.date}`,
    });
  }
  if (isOwner && pendingAdjustments > 0) {
    rows.push({
      key: 'adjustments',
      tone: 'warning',
      title: t('home.attention.adjustments', { count: pendingAdjustments }),
      detail: t('home.attention.adjustmentsDetail'),
      actionLabel: t('home.attention.review'),
      to: '/stock/adjustments?status=pending',
    });
  }
  if (isOwner && pendingCounts > 0) {
    rows.push({
      key: 'counts',
      tone: 'warning',
      title: t('home.attention.counts', { count: pendingCounts }),
      detail: t('home.attention.countsDetail'),
      actionLabel: t('home.attention.review'),
      to: '/stock/counts?status=submitted',
    });
  }

  // A finished month the owner can close (its numbers are then final)
  const nextClose = monthClose?.nextToClose;
  if (isOwner && nextClose?.canClose) {
    const month = monthLabel(nextClose, i18n.language);
    rows.push({
      key: 'monthClose',
      tone: 'info',
      title: t('home.attention.closeMonth', { month }),
      detail: t('home.attention.closeMonthDetail'),
      actionLabel: t('home.attention.view'),
      to: '/reports',
    });
  }

  const lowItems = Array.isArray(lowStock) ? lowStock : [];
  const lowCount = summary?.lowStockItemCount ?? lowItems.length;
  if (lowCount > 0) {
    const worst = [...lowItems].sort((a, b) => (a.currentQuantity ?? 0) - (b.currentQuantity ?? 0))[0];
    rows.push({
      key: 'low',
      tone: worst && worst.currentQuantity <= 0 ? 'danger' : 'warning',
      title: t('home.attention.lowStock', { count: lowCount }),
      detail: worst
        ? t('home.attention.lowStockDetail', {
            name: worst.itemName,
            qty: worst.currentQuantity,
            branch: worst.branchName ?? '',
          })
        : null,
      actionLabel: t('home.attention.reorder'),
      to: '/stock',
    });
  }

  const owed = Number(summary?.outstandingCreditTotal) || 0;
  const dueList = Array.isArray(dues) ? dues : [];
  if (owed > 0) {
    const top = dueList[0];
    rows.push({
      key: 'dues',
      tone: 'info',
      title: t('home.attention.owed', { amount: fmtCurr(owed, 0) }),
      detail: top ? t('home.attention.owedDetail', { name: top.name, amount: fmtCurr(top.currentBalance, 0) }) : null,
      actionLabel: t('home.attention.collect'),
      to: '/customer-ledgers',
    });
  }

  const todayRows = branchesToday?.branches ?? [];
  if (isOwner && todayRows.length > 1) {
    const quiet = todayRows.filter((b) => !b.saleCount);
    if (quiet.length > 0 && quiet.length < todayRows.length) {
      rows.push({
        key: 'quiet',
        tone: 'warning',
        title: t('home.attention.noSales', { count: quiet.length }),
        detail: quiet.map((b) => b.branchName).join(', '),
        actionLabel: t('home.attention.view'),
        to: '/reports/branches',
      });
    }
  }

  return (
    <Card className="flex flex-col">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h2 className="text-body font-semibold text-fg">{t('home.attention.title')}</h2>
        {!loading && rows.length > 0 && (
          <span className="rounded-full bg-primary px-2 py-0.5 text-caption font-bold text-primary-foreground">
            {rows.length}
          </span>
        )}
      </div>
      {loading ? (
        <div className="space-y-3 p-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : rows.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-1 p-6 text-center">
          <p className="text-body-sm font-semibold text-fg">{t('home.attention.allClear')}</p>
          <p className="text-caption text-muted">{t('home.attention.allClearDetail')}</p>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {rows.map(({ key, ...row }) => (
            <Row key={key} {...row} />
          ))}
        </ul>
      )}
    </Card>
  );
}
