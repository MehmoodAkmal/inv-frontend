import { useEffect, useRef } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { EmptyState, buttonVariants } from '../../design-system';
import { useAuth } from '../../context/AuthContext';
import { useCanSeeCost } from '../../utils/useCanSeeCost';
import { hasFeature } from '../../utils/features';
import { useBranchSelection } from '../../navigation/branchSelection';
import NavIcon from '../../navigation/navIcons';
import TillCard from '../home/TillCard';
import { retryOf, wasRefused } from '../home/homeUtils';
import MonthLedger from '../home/MonthLedger';
import RecentSales from '../home/RecentSales';
import BranchHeader from './BranchHeader';
import BranchStockCard from './BranchStockCard';
import BranchStaffCard from './BranchStaffCard';
import BranchTransfersCard from './BranchTransfersCard';
import { useBranchPageData } from './useBranchPageData';

/**
 * One branch (/branches/:id): today, the month so far, stock, staff, latest
 * sales and stock on the road. Owners can open any branch and the top-bar
 * branch choice follows this page (so the stock screens show this branch);
 * managers only see their own.
 */
function BranchView({ id }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { branches, selectedBranchId, setSelectedBranchId } = useBranchSelection();
  const d = useBranchPageData(id);
  const { isOwner, can } = d;
  const showValue = useCanSeeCost();
  const { user } = useAuth();
  const on = (key) => hasFeature(user, key);

  // Owner: this page chooses the branch in the top bar...
  const choose = useRef(setSelectedBranchId);
  useEffect(() => {
    choose.current = setSelectedBranchId;
  });
  useEffect(() => {
    if (isOwner) choose.current(id);
  }, [isOwner, id]);

  // ...and picking another branch in the top bar opens that branch's page.
  const lastSelection = useRef(selectedBranchId);
  useEffect(() => {
    const prev = lastSelection.current;
    lastSelection.current = selectedBranchId;
    if (!isOwner || prev === selectedBranchId) return;
    if (selectedBranchId !== 'all' && selectedBranchId !== id) navigate(`/branches/${selectedBranchId}`);
  }, [isOwner, selectedBranchId, id, navigate]);

  if (d.branch.isError) {
    return (
      <EmptyState
        icon={<NavIcon name="building" />}
        title={t('branchPage.notFound.title')}
        message={t('branchPage.notFound.body')}
        action={
          isOwner ? (
            <Link to="/branches" className={buttonVariants({ variant: 'primary' })}>
              {t('branchPage.notFound.back')}
            </Link>
          ) : null
        }
      />
    );
  }

  const showMoney = can('reports', 'dashboard');
  const showPnl = can('reports', 'profitLoss');
  const showStock = can('stock', 'view') || can('reports', 'lowStock');
  const showTransfers = can('transfers', 'view') && d.isMultiBranch;

  return (
    <div className="mx-auto max-w-[1280px] space-y-6">
      <BranchHeader
        branch={d.branch.data}
        branches={branches}
        loading={d.branch.isLoading}
        canSwitch={isOwner}
        onSwitch={(next) => navigate(`/branches/${next}`)}
        showReport={showPnl}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {showMoney && <TillCard
            summary={d.summary.data}
            loading={d.summary.isLoading}
            showCredit={on('udhaar')}
            showAccounts={on('moneyAccounts')}
            canCloseDay={can('dayClose', 'close')}
            showProfit={showPnl}
            onRetry={retryOf(d.summary)}
          />}
        {on('profitReports') && (showPnl || showMoney) && (
          <MonthLedger
            pnl={d.monthPnl.data}
            prev={d.prevMonthPnl.data}
            loading={d.monthPnl.isLoading}
            unavailable={!showPnl || wasRefused(d.monthPnl)}
            onRetry={retryOf(d.monthPnl)}
            alwaysShowCosts={on('expenses') || on('salaries')}
          />
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
        {showStock && (
          <BranchStockCard
            stock={d.stock}
            lowStock={d.lowStock}
            showValue={showValue}
            showLow={can('reports', 'lowStock')}
          />
        )}
        {isOwner && <BranchStaffCard staff={d.staff} />}
        {showTransfers && <BranchTransfersCard transfers={d.transfers} />}
      </div>

      {can('sales', 'view') && <RecentSales sales={d.sales.data} loading={d.sales.isLoading} onRetry={retryOf(d.sales)} />}
    </div>
  );
}

export default function BranchPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { ownBranch } = useBranchSelection();
  const isOwner = user?.role === 'admin';

  // Managers may open their own branch only
  if (!isOwner && ownBranch?.id && ownBranch.id !== id) return <Navigate to={`/branches/${ownBranch.id}`} replace />;
  return <BranchView key={id} id={id} />;
}
