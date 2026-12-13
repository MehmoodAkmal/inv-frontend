import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQueries } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { EmptyState, PageHeader, Skeleton, buttonVariants, toISODate } from '../../design-system';
import { monthQuery } from './dayCloseQueries';
import { useDayCloseAccess } from './useDayCloseAccess';
import DayCloseSubnav from './DayCloseSubnav';
import DayChooser from './DayChooser';
import UnclosedDays from './UnclosedDays';
import TodayStatusList from './TodayStatusList';
import { useBranchCount } from '../../navigation/branchSelection';
import CloseForm from './CloseForm';
import CloseRecord from './CloseRecord';
import SentBackBanner from './SentBackBanner';
import { findClose, findUnclosed, formatDay, isSentBack, monthOf, pendingList, shiftMonth, unclosedList } from './dayCloseUtils';

/**
 * Close the day: count the cash drawer of a branch and save it. Branch and
 * day live in the URL (?branch=&date=) so Home and the history can link here.
 */
export default function DayClosePage() {
  const { t, i18n } = useTranslation();
  const access = useDayCloseAccess();
  const { isMultiBranch } = useBranchCount();
  const [params, setParams] = useSearchParams();
  const [justClosedId, setJustClosedId] = useState(null);
  const localToday = toISODate(new Date());

  const urlBranch = params.get('branch');
  const branchId = access.isOwner
    ? urlBranch && access.activeBranches.some((b) => String(b._id) === urlBranch)
      ? urlBranch
      : access.defaultBranchId
    : access.defaultBranchId;
  const urlDate = params.get('date');
  const date = urlDate && /^\d{4}-\d{2}-\d{2}$/.test(urlDate) && urlDate <= localToday ? urlDate : localToday;
  const thisMonth = monthOf(localToday);

  const write = (next) =>
    setParams(
      (p) => {
        for (const [k, v] of Object.entries(next)) {
          if (v) p.set(k, v);
          else p.delete(k);
        }
        return p;
      },
      { replace: true }
    );

  // The chosen day's month, plus this month and last month for "days not closed yet"
  const months = [...new Set([monthOf(date), thisMonth, shiftMonth(thisMonth, -1)])];
  const results = useQueries({ queries: months.map((m) => monthQuery(branchId, m)) });
  const dayMonth = results[0];
  const today = dayMonth.data?.today ?? localToday;
  const unclosed = unclosedList(results.map((r) => r.data), { branchId });
  const pending = pendingList(results.map((r) => r.data), { branchId });
  const saved = findClose(dayMonth.data, branchId, date);
  // Sent back by the owner: count and close the day again
  const sentBackClose = isSentBack(saved) ? saved : null;
  const sentBackDay = findUnclosed(dayMonth.data, branchId, date);
  const sentBack =
    sentBackClose || sentBackDay?.rejected
      ? { reason: sentBackClose?.decisionNote || sentBackDay?.rejectReason || '', previous: sentBackClose }
      : null;
  const close = sentBackClose ? null : saved;
  const branchName = access.branchName(branchId) || access.ownBranch?.name || '';
  const dayLabel = formatDay(date, i18n.language, { weekday: 'long', day: 'numeric', month: 'long' });

  const setDate = (d) => write({ date: d === localToday ? null : d });

  const nextLinks = [
    access.can('sales', 'create') && { to: '/pos', label: t('dayClose.next.counter') },
    access.canHistory && { to: '/day-close/history', label: t('dayClose.next.history') },
  ].filter(Boolean);

  let main;
  if (!branchId) {
    main = (
      <EmptyState
        title={t('dayClose.noBranchTitle')}
        message={t('dayClose.noBranch')}
        action={
          access.isOwner ? (
            <Link to="/branches" className={buttonVariants({ variant: 'primary' })}>
              {t('dayClose.addBranch')}
            </Link>
          ) : null
        }
      />
    );
  } else if (dayMonth.isLoading) {
    main = (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  } else if (close) {
    main = (
      <CloseRecord
        key={close.id ?? `${branchId}|${date}`}
        close={close}
        dayLabel={dayLabel}
        branchName={branchName}
        justClosed={justClosedId === close.id}
        nextLinks={justClosedId === close.id ? nextLinks : []}
        isOwner={access.isOwner}
        canReview={access.can('sales', 'review')}
      />
    );
  } else {
    main = (
      <CloseForm
        key={`${branchId}|${date}|${sentBackClose?.id ?? ''}`}
        banner={sentBack ? <SentBackBanner reason={sentBack.reason} previous={sentBack.previous} /> : null}
        branchId={branchId}
        branchName={branchName}
        date={date}
        dayLabel={dayLabel}
        isToday={date === today}
        canClose={access.canClose}
        onClosed={(record) => setJustClosedId(record?.id ?? null)}
      />
    );
  }

  return (
    <div className="mx-auto max-w-[1100px]">
      <DayCloseSubnav />
      <PageHeader title={t('dayClose.title')} description={t('dayClose.description')} />
      {/* Phones: choose → count → days not closed. Desktop: count on the left, the rest on the right. */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[auto_1fr]">
        <div className="lg:col-start-2 lg:row-start-1">
          <DayChooser
            isOwner={access.isOwner}
            branches={access.branches}
            activeBranches={access.activeBranches}
            branchId={branchId}
            branchName={branchName}
            onBranch={(id) => write({ branch: id })}
            date={date}
            today={today}
            onDate={setDate}
          />
        </div>
        <div className="min-w-0 lg:col-start-1 lg:row-span-2 lg:row-start-1">{main}</div>
        {branchId && (
          <div className="space-y-6 lg:col-start-2 lg:row-start-2">
            {/* Owners of 2+ branches: today in every branch; a tap opens that branch's today */}
            {access.isOwner && isMultiBranch && (
              <TodayStatusList month={thisMonth} branchId={branchId} onBranch={(id) => write({ branch: id, date: null })} />
            )}
            <UnclosedDays
              unclosed={unclosed}
              pending={pending}
              loading={results.some((r) => r.isLoading)}
              branchId={branchId}
              date={date}
              onDate={setDate}
            />
          </div>
        )}
      </div>
    </div>
  );
}
