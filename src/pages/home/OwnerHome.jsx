import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { BUSINESS_TIMEZONE, buttonVariants, formatPeriod, getPeriod } from '../../design-system';
import { useOwnerHomeData } from './useOwnerHomeData';
import { greetingKey } from './homeUtils';
import TillCard from './TillCard';
import AttentionList from './AttentionList';
import BranchStrip from './BranchStrip';
import MonthLedger from './MonthLedger';
import WeekBars from './WeekBars';
import RecentSales from './RecentSales';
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
  const udhaar = on('udhaar');
  const profit = on('profitReports');
  const now = new Date();
  const dateLabel = new Intl.DateTimeFormat(i18n.language === 'ur' ? 'ur-PK' : 'en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: BUSINESS_TIMEZONE,
  }).format(now);
  const quarterLabel = formatPeriod(getPeriod('quarter'), t, i18n.language);

  return (
    <div className="mx-auto max-w-[1280px] space-y-6">
      {/* Greeting and the two things owners do most */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-body-sm text-muted">
            {dateLabel} <span aria-hidden="true">·</span> {quarterLabel}
          </p>
          <h1 className="mt-1 text-title font-bold text-fg sm:text-display">
            {t(greetingKey(now), { name: user?.firstName ?? '' })}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {(d.isOwner || d.can('stock', 'addPurchase')) && (
            <Link to="/stock/in" className={buttonVariants({ variant: 'secondary' })}>
              {t('home.actions.stockIn')}
            </Link>
          )}
          {d.can('sales', 'create') && (
            <Link to="/pos" className={buttonVariants({ variant: 'primary' })}>
              {t('home.actions.newSale')}
            </Link>
          )}
        </div>
      </header>

      {/* Guided setup progress until the owner has finished (or skipped) every step */}
      {d.isOwner && <SetupCard />}

      {/* Today: the till and the to-do list */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <TillCard
          summary={d.summary.data}
          loading={d.summary.isLoading}
          showCredit={udhaar}
          showAccounts={on('moneyAccounts')}
        />
        <AttentionList
          lowStock={d.lowStock.data}
          dues={d.dues.data}
          summary={udhaar || !d.summary.data ? d.summary.data : { ...d.summary.data, outstandingCreditTotal: 0 }}
          compareLink={on('reports')}
          branchesToday={d.oneBranch || !d.isMultiBranch ? null : d.branchesToday.data}
          incoming={d.incoming.data}
          pendingAdjustments={d.pendingAdjustments.data}
          pendingCounts={d.pendingCounts.data}
          monthClose={d.monthClose.data}
          salesToReview={d.salesReview?.data}
          unclosedDays={d.recentDayCloses?.data?.unclosed}
          todayStatus={d.recentDayCloses?.data?.todayStatus}
          pendingDayCloses={d.pendingDayCloses?.data}
          ratesNotSet={d.rates?.data?.notSet}
          isOwner={d.isOwner}
          loading={d.summary.isLoading}
        />
      </div>

      {/* Every branch side by side; hidden when the owner picked one branch or has only one */}
      {d.isOwner && d.isMultiBranch && !d.oneBranch && (
        <BranchStrip
          branches={d.branches.data}
          todayRows={d.branchesToday.data?.branches}
          monthRows={d.branchesMonth.data?.branches}
          loading={d.branches.isLoading || d.branchesToday.isLoading}
          showCompare={on('reports')}
          showProfit={profit}
        />
      )}

      {/* The month and the week */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {profit && (
          <MonthLedger
            pnl={d.monthPnl.data}
            prev={d.prevMonthPnl.data}
            loading={d.monthPnl.isLoading}
            unavailable={!d.can('reports', 'profitLoss') || d.monthPnl.isError}
            alwaysShowCosts={on('expenses') || on('salaries')}
          />
        )}
        <WeekBars trend={d.summary.data?.trend7Days} loading={d.summary.isLoading} showCredit={udhaar} />
      </div>

      <RecentSales sales={d.recentSales.data} branches={d.branches.data} loading={d.recentSales.isLoading} />
    </div>
  );
}
