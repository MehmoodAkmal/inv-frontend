import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { BUSINESS_TIMEZONE, FormError, cn, formatPeriod, getPeriod } from '../../design-system';
import { useOwnerHomeData } from './useOwnerHomeData';
import { couldNotLoad, greetingKey, retryOf, wasRefused } from './homeUtils';
import TillCard from './TillCard';
import AttentionList from './AttentionList';
import BalancesCard from './BalancesCard';
import BranchStrip from './BranchStrip';
import MonthLedger from './MonthLedger';
import WeekBars from './WeekBars';
import RecentSales from './RecentSales';
import QuickActions from './QuickActions';
import SetupCard from './SetupCard';
import { hasFeature } from '../../utils/features';

/**
 * Owner Home (new design). Reads top to bottom the way an owner thinks:
 * how is today going → what needs me → how is each branch doing → how is the
 * month going → what just happened.
 */
export default function OwnerHome() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const d = useOwnerHomeData();
  const on = (key) => hasFeature(user, key);
  const now = new Date();
  const dateLabel = new Intl.DateTimeFormat(i18n.language === 'ur' ? 'ur-PK' : 'en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: BUSINESS_TIMEZONE,
  }).format(now);
  const quarterLabel = formatPeriod(getPeriod('quarter'), t, i18n.language);

  return (
    <div className="mx-auto max-w-[1280px] space-y-4 sm:space-y-6">
      <header>
        <p className="text-body-sm text-muted">
          {dateLabel}
          <span className="hidden sm:inline">
            {' '}
            <span aria-hidden="true">·</span> {quarterLabel}
          </span>
        </p>
        <h1 className="mt-1 text-title font-bold text-fg sm:text-display">
          {t(greetingKey(now), { name: user?.firstName ?? '' })}
        </h1>
      </header>

      <QuickActions />

      {/* Guided setup progress until the owner has finished (or skipped) every step */}
      {d.isOwner && <SetupCard />}

      {d.allFailed ? (
        // One line for the whole page, not the same line in every card
        <FormError message={t('home.loadFailed')} onRetry={d.retryAll} />
      ) : (
        <HomeParts d={d} on={on} />
      )}
    </div>
  );
}

function HomeParts({ d, on }) {
  const udhaar = on('udhaar');
  const profit = on('profitReports');
  const showMoney = d.can('reports', 'dashboard');
  // What the to-do list is made of. Low stock counts come with the summary; the list only adds a name.
  const todo = [
    d.summary, d.incoming, d.pendingAdjustments, d.pendingCounts, d.monthClose, d.salesReview, d.recentDayCloses, d.pendingDayCloses, d.rates,
    ...(d.summary.data ? [] : [d.lowStock]),
    ...(on('reports') && d.isMultiBranch && !d.oneBranch ? [d.branchesToday] : []),
  ];
  const todoFailed = todo.filter(couldNotLoad);
  const balances = d.balances.data;

  return (
    <>
      {/* Today: the till and the to-do list */}
      <div className={cn('grid grid-cols-1 gap-4 sm:gap-6', showMoney && 'lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]')}>
        {showMoney && (
          <TillCard
            summary={d.summary.data}
            loading={d.summary.isLoading}
            showCredit={udhaar}
            showAccounts={on('moneyAccounts')}
            canCloseDay={d.can('dayClose', 'close')}
            showProfit={d.can('reports', 'profitLoss')}
            onRetry={retryOf(d.summary)}
          />
        )}
        <AttentionList
          lowStock={d.lowStock.data}
          dues={d.dues.data}
          // The amount is in the balances card; here only when that could not be loaded (an older server)
          hideOwed={d.balances.isLoading || typeof balances?.toReceive?.amount === 'number'}
          summary={udhaar || !d.summary.data ? d.summary.data : { ...d.summary.data, outstandingCreditTotal: 0 }}
          compareLink={on('reports')}
          branchesToday={d.oneBranch || !d.isMultiBranch ? null : d.branchesToday.data}
          incoming={d.incoming.data}
          pendingAdjustments={d.pendingAdjustments.data}
          pendingCounts={d.pendingCounts.data}
          monthClose={d.monthClose.data}
          salesToReview={d.salesReview.data}
          unclosedDays={d.recentDayCloses.data?.unclosed}
          todayStatus={d.recentDayCloses.data?.todayStatus}
          pendingDayCloses={d.pendingDayCloses.data}
          ratesNotSet={d.rates.data?.notSet}
          isOwner={d.isOwner}
          loading={todo.some((q) => q.isLoading) || d.balances.isLoading}
          onRetry={todoFailed.length ? () => todoFailed.forEach((q) => q.refetch()) : undefined}
        />
      </div>

      <BalancesCard
        balances={balances}
        loading={d.balances.isLoading}
        onRetry={d.balances.failed ? () => d.balances.refetch() : undefined}
        // The list of dues covers the whole business, so its first name fits only there
        topCustomer={balances && !balances.branchId ? d.dues.data?.[0] : null}
        payIsForAll={d.isMultiBranch && Boolean(balances?.branchId) && Boolean(balances.toPay?.allBranches)}
      />

      {/* Every branch side by side; hidden when the owner picked one branch or has only one */}
      {d.isOwner && d.isMultiBranch && !d.oneBranch && (
        <BranchStrip
          branches={d.branches.data}
          todayRows={d.branchesToday.data?.branches}
          monthRows={d.branchesMonth.data?.branches}
          loading={d.branches.isLoading || d.branchesToday.isLoading}
          showCompare={on('reports')}
          showProfit={profit}
          onRetry={retryOf(d.branchesToday)}
        />
      )}

      {/* The month and the week */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {profit && (
          <MonthLedger
            pnl={d.monthPnl.data}
            prev={d.prevMonthPnl.data}
            loading={d.monthPnl.isLoading}
            unavailable={!d.can('reports', 'profitLoss') || wasRefused(d.monthPnl)}
            alwaysShowCosts={on('expenses') || on('salaries')}
            onRetry={retryOf(d.monthPnl)}
          />
        )}
        {showMoney && (
          <WeekBars trend={d.summary.data?.trend7Days} loading={d.summary.isLoading} showCredit={udhaar} onRetry={retryOf(d.summary)} />
        )}
      </div>

      {d.can('sales', 'view') && (
        <RecentSales
          sales={d.recentSales.data}
          branches={d.branches.data}
          loading={d.recentSales.isLoading}
          onRetry={retryOf(d.recentSales)}
        />
      )}
    </>
  );
}
