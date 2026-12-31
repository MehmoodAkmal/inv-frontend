import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, Card, NUDGE_HOUR, Skeleton, cn, buttonVariants, karachiHour } from '../../design-system';
import { useCurrency } from '../../utils/currency';
import { packText } from '../../utils/packs';
import { monthLabel } from '../reports/reportUtils';
import { bigDifferenceCloses, differenceOf, formatDay, showTodayNudge, todayNotClosed } from '../dayclose/dayCloseUtils';
import { isolate } from '../dayclose/closeShare';
import { useMoney } from '../dayclose/useMoney';
import { HOME_REASONS } from '../sales/review/reviewUtils';
import PartFailed from './PartFailed';
import { useBranchCount } from '../../navigation/branchSelection';

/** Big-difference closes that get their own row; any more stay in the "waiting" count. */
const BIG_ROWS_MAX = 2;

const TONES = {
  danger: 'bg-danger',
  warning: 'bg-warning',
  info: 'bg-info',
};

/** Reasons named in the "sales to review" row; the rest become "+N". */
const WHY_MAX = 3;

/**
 * Title and detail of the "sales to review" row. summary: reviewQueueSummary().
 * - all only sold more than in stock: "N offline sales sold more than was in stock"
 *   ("offline" only when every one of them was offline)
 * - all only came after the day was closed: "N sales came in after the day was closed"
 * - anything else: "N sales need your review", and how many for each reason
 *   (not when only part of the list was loaded: the counts are not known)
 */
function reviewRow(summary, t) {
  const count = Number(summary?.total) || 0;
  if (count <= 0) return null;
  const { exact, stock, late, stockAllOffline, reasons } = summary;
  const why = HOME_REASONS.filter((reason) => reasons[reason] > 0);
  if (exact && why.length === 1 && stock === count) {
    return {
      title: t(stockAllOffline ? 'home.attention.salesReview' : 'home.attention.salesReviewStock', { count }),
      detail: t('home.attention.salesReviewDetail'),
    };
  }
  if (exact && why.length === 1 && late === count) {
    return { title: t('home.attention.salesReviewLate', { count }), detail: t('home.attention.salesReviewLateDetail') };
  }
  const named = why.slice(0, WHY_MAX).map((reason) => t(`home.attention.why.${reason}`, { count: reasons[reason] }));
  const more = why.length - WHY_MAX;
  return {
    title: t('home.attention.salesReviewAny', { count }),
    detail:
      exact && named.length
        ? [...named, ...(more > 0 ? [isolate(`+${more}`)] : [])].join(' · ')
        : t('home.attention.salesReviewAnyDetail'),
  };
}

/** wrapDetail: a long detail may take a second line instead of being cut. */
function Row({ tone, title, detail, wrapDetail = false, actionLabel, to }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span aria-hidden="true" className={cn('h-2.5 w-2.5 shrink-0 rounded-full', TONES[tone])} />
      <div className="min-w-0 flex-1">
        <p className="text-body-sm font-semibold text-fg">{title}</p>
        {detail && <p className={cn('text-caption text-muted', wrapDetail ? 'ds-name line-clamp-2' : 'truncate')}>{detail}</p>}
      </div>
      <Link to={to} className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
        {actionLabel}
      </Link>
    </li>
  );
}

/**
 * The owner's to-do list for today, most urgent first. Only things that need a
 * decision appear here; when nothing does, it says so plainly. "All clear" needs
 * every answer: loading while some are on their way (and nothing is listed yet),
 * onRetry when some could not be loaded. hideOwed: the balances card shows that amount.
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
  todayStatus,
  pendingDayCloses,
  ratesNotSet = 0,
  isOwner,
  loading,
  compareLink = true,
  hideOwed = false,
  onRetry,
}) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const money = useMoney();
  const { isSingleBranch, isMultiBranch } = useBranchCount();
  const rows = [];
  const dayText = (date) => formatDay(date, i18n.language, { weekday: 'short', day: 'numeric', month: 'short' });
  const closeBranchId = (c) => String(c.branchId?._id ?? c.branchId ?? '');
  const closeBranchName = (c) => c.branchName ?? c.branchId?.name ?? '';

  // Owner approvals: closes waiting for the OK. The ones with a big difference
  // (over Rs 500 short or extra) come first, one danger row each; the rest
  // share one "waiting for your OK" row further down.
  const waitingCloses = isOwner && Array.isArray(pendingDayCloses) ? pendingDayCloses : [];
  const bigCloses = bigDifferenceCloses(waitingCloses).slice(0, BIG_ROWS_MAX);
  for (const c of bigCloses) {
    const diff = differenceOf(c);
    const branch = isSingleBranch ? '' : closeBranchName(c);
    const short = diff.kind === 'short';
    const titleKey = branch
      ? short ? 'home.attention.bigShort' : 'home.attention.bigExtra'
      : short ? 'home.attention.bigShortNoBranch' : 'home.attention.bigExtraNoBranch';
    const by = typeof c.closedBy === 'object' && c.closedBy ? (c.closedBy.name ?? '') : '';
    rows.push({
      key: `dayCloseBig-${c.id ?? c._id ?? `${closeBranchId(c)}|${c.date}`}`,
      tone: 'danger',
      title: t(titleKey, {
        amount: money(diff.amount),
        branch,
        day: dayText(c.date),
      }),
      detail: by ? t('home.attention.bigDetail', { name: by }) : t('home.attention.bigDetailNoName'),
      actionLabel: t('home.attention.check'),
      to: `/day-close?branch=${closeBranchId(c)}&date=${c.date}`,
    });
  }
  const remainingCloses = waitingCloses.filter((c) => !bigCloses.includes(c));

  // Daily-rate products still on their last rate: a morning job
  if (isOwner && ratesNotSet > 0) {
    rows.push({
      key: 'rates',
      tone: 'warning',
      title: t('home.attention.rates'),
      detail: t('home.attention.ratesDetail', { count: ratesNotSet }),
      actionLabel: t('home.attention.setRates'),
      to: '/rates',
    });
  }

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
    rows.push({ key: 'salesReview', tone: 'warning', wrapDetail: true, ...review, actionLabel: t('home.attention.review'), to: '/sales/review' });
  }

  // Evening reminder (from 9pm Pakistan time, checked when Home draws):
  // branches that sold today but have not closed the day, or were sent back.
  // A close waiting for the owner's OK counts as closed.
  if (showTodayNudge(todayStatus, karachiHour(), NUDGE_HOUR)) {
    const open = todayNotClosed(todayStatus);
    // "N branches …" with the names only for an owner of a shop with 2+
    // branches (not while branches load); otherwise just "Today isn't closed".
    const named = isOwner && isMultiBranch;
    rows.push({
      key: 'todayOpen',
      tone: 'warning',
      title: named ? t('home.attention.todayOpen', { count: open.length }) : t('home.attention.todayOpenOne'),
      detail: named ? open.map((r) => r.branchName).filter(Boolean).join(', ') : t('home.attention.todayOpenDetail'),
      actionLabel: t('home.attention.closeDay'),
      to: open.length === 1 ? `/day-close?branch=${encodeURIComponent(String(open[0].branchId))}` : '/day-close',
    });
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

  // Owner approvals: the other day closes by a manager / cashier, oldest first
  if (remainingCloses.length > 0) {
    const oldest = [...remainingCloses].sort((a, b) => String(a.date).localeCompare(String(b.date)))[0];
    rows.push({
      key: 'dayClosePending',
      tone: 'warning',
      title: t('home.attention.dayClosePending', { count: remainingCloses.length }),
      detail: t('home.attention.dayClosePendingDetail', {
        day: [closeBranchName(oldest), dayText(oldest.date)].filter(Boolean).join(' · '),
      }),
      actionLabel: t('home.attention.check'),
      to: `/day-close?branch=${closeBranchId(oldest)}&date=${oldest.date}`,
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
            qty: packText(worst.currentQuantity, worst, t) ?? worst.currentQuantity,
            branch: worst.branchName ?? '',
          })
        : null,
      actionLabel: t('home.attention.reorder'),
      to: '/stock',
    });
  }

  const owed = Number(summary?.outstandingCreditTotal) || 0;
  const dueList = Array.isArray(dues) ? dues : [];
  if (owed > 0 && !hideOwed) {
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
  if (isOwner && compareLink && todayRows.length > 1) {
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
        {rows.length > 0 && (
          <span className="rounded-full bg-primary px-2 py-0.5 text-caption font-bold text-primary-foreground">
            {rows.length}
          </span>
        )}
      </div>
      {loading && rows.length === 0 ? (
        <div className="space-y-3 p-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : rows.length === 0 && onRetry ? (
        <PartFailed onRetry={onRetry} />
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
          {onRetry && (
            <li className="flex items-center gap-3 px-4 py-3">
              <p role="status" className="flex-1 text-caption text-muted">
                {t('home.attention.someFailed')}
              </p>
              <Button variant="secondary" size="sm" onClick={onRetry}>
                {t('validation.retry')}
              </Button>
            </li>
          )}
        </ul>
      )}
    </Card>
  );
}
