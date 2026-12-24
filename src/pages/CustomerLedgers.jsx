import { useState, useEffect, useMemo, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, FormError, SearchInput } from '../design-system';
import { BranchFilter } from './filters/FilterParts';
import BalanceMessageDialog from './slips/BalanceMessageDialog';
import { canSendBalance } from './slips/slip';
import SwitchedOffBadge from './customers/SwitchedOffBadge';
import { useAuth } from '../context/AuthContext';
import { getCustomers } from '../services/customerService';
import { getOutstandingBalance } from '../services/paymentService';
import { getBranches } from '../services/branchService';

import {
  StatCard,
  DataTable,
  SkeletonCard,
} from '../components/ui';
import { useCurrency } from '../utils/currency';
import { formatDate, formatMonthYear } from '../utils/dates';
import { phoneMatches } from '../utils/phone';

// ── Helpers ─────────────────────────────────────────────────────────────────
const fmtd = (d) => {
  if (!d) return '—';
  return formatDate(d);
};

const getDaysSince = (d) => {
  if (!d) return null;
  const diff = Date.now() - new Date(d).getTime();
  return Math.max(0, Math.floor(diff / (1000 * 60 * 60 * 24)));
};

export default function CustomerLedgers() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const { formatCurrency: fmtCurr } = useCurrency();
  const navigate = useNavigate();

  const isAdmin = user?.role === 'admin';
  const isManagerOrCashier = user?.role === 'manager' || user?.role === 'cashier';

  // State
  const [customers, setCustomers] = useState([]);
  const [branches, setBranches] = useState([]);
  const [summaryData, setSummaryData] = useState({
    totalOutstanding: 0,
    totalCollectedThisMonth: 0,
  });
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [readAt, setReadAt] = useState(null); // when the balances were asked for
  const [messageTo, setMessageTo] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [selectedBranch, setSelectedBranch] = useState('');
  const [balanceFilter, setBalanceFilter] = useState('all'); // 'all' | 'balance' | 'settled' | 'overdue'
  const [highestFirst, setHighestFirst] = useState(true);

  // Fetch branches
  useEffect(() => {
    getBranches()
      .then((res) => {
        if (res.data?.success) {
          setBranches(res.data.data || []);
        }
      })
      .catch(() => {});
  }, []);

  // Fetch customers and summary
  const fetchData = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    const askedAt = new Date();
    try {
      const params = {};
      if (isAdmin && selectedBranch) {
        params.branchId = selectedBranch;
      }

      const [custRes, outRes] = await Promise.allSettled([
        getCustomers({ ...params, includeInactive: true }),
        getOutstandingBalance(params),
      ]);

      let custList = [];
      if (custRes.status === 'fulfilled' && custRes.value?.data?.success) {
        // A switched-off customer is listed only while there is a balance (the total counts it)
        custList = (custRes.value.data.data || []).filter((c) => c.isActive !== false || Number(c.currentBalance));
        setCustomers(custList);
        setReadAt(askedAt);
      } else {
        // Without the customer list there is nothing to show: say so, with "Try again"
        setLoadFailed(true);
      }

      if (outRes.status === 'fulfilled' && outRes.value?.data?.success) {
        const outSummary = outRes.value.data.summary;
        const outData = outRes.value.data.data || [];

        const totalOut =
          outSummary?.totalOutstanding ??
          outData.reduce((sum, c) => sum + (c.currentBalance > 0 ? c.currentBalance : 0), 0);

        setSummaryData({
          totalOutstanding: totalOut,
          totalCollectedThisMonth: outSummary?.totalCollectedThisMonth ?? 0,
        });
      } else {
        // Fallback calculation from customer list
        const totalOut = custList.reduce(
          (sum, c) => sum + (c.currentBalance > 0 ? c.currentBalance : 0),
          0
        );
        setSummaryData((prev) => ({
          ...prev,
          totalOutstanding: totalOut,
        }));
      }
    } catch (err) {
      console.error('CustomerLedgers fetch error:', err);
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [isAdmin, selectedBranch]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Derived calculations for overdue (>30 days with positive balance)
  const customersWithOverdueStatus = useMemo(() => {
    return customers.map((c) => {
      const lastTx = c.lastTransactionDate || c.updatedAt || c.createdAt;
      const daysSince = getDaysSince(lastTx);
      const isOverdue = (c.currentBalance || 0) > 0 && daysSince !== null && daysSince > 30;

      // Extract branch name
      let branchName = '—';
      if (c.branch) {
        branchName = c.branch;
      } else if (c.branchId?.name) {
        branchName = c.branchId.name;
      } else if (c.branchId) {
        const bid = c.branchId?._id ?? c.branchId;
        const match = branches.find((b) => b._id === bid);
        if (match) branchName = match.name;
      }

      return {
        ...c,
        lastTransactionDate: lastTx,
        daysSince,
        isOverdue,
        branchName,
      };
    });
  }, [customers, branches]);

  // Overall stats
  const overdueCount = useMemo(() => {
    return customersWithOverdueStatus.filter((c) => c.isOverdue).length;
  }, [customersWithOverdueStatus]);

  const totalOutstandingCalc = useMemo(() => {
    return summaryData.totalOutstanding > 0
      ? summaryData.totalOutstanding
      : customersWithOverdueStatus.reduce(
          (sum, c) => sum + (c.currentBalance > 0 ? c.currentBalance : 0),
          0
        );
  }, [summaryData.totalOutstanding, customersWithOverdueStatus]);

  // Filtered & Sorted data
  const filteredCustomers = useMemo(() => {
    return customersWithOverdueStatus
      .filter((c) => {
        // Name / Phone search
        if (search.trim()) {
          const q = search.trim().toLowerCase();
          if (!c.name?.toLowerCase().includes(q) && !phoneMatches(c.phone, q)) return false;
        }

        // Branch filter (for admin)
        if (isAdmin && selectedBranch) {
          const bid = c.branchId?._id ?? c.branchId;
          if (bid !== selectedBranch) return false;
        }

        // Balance Status filter
        if (balanceFilter === 'balance' && (c.currentBalance || 0) <= 0) return false;
        if (balanceFilter === 'settled' && (c.currentBalance || 0) > 0) return false;
        if (balanceFilter === 'overdue' && !c.isOverdue) return false;

        return true;
      })
      .sort((a, b) => {
        if (highestFirst) {
          // Sort by highest balance first, then name
          const balDiff = (b.currentBalance || 0) - (a.currentBalance || 0);
          if (balDiff !== 0) return balDiff;
          return (a.name || '').localeCompare(b.name || '');
        }
        // Default alphabetical by name
        return (a.name || '').localeCompare(b.name || '');
      });
  }, [customersWithOverdueStatus, search, isAdmin, selectedBranch, balanceFilter, highestFirst]);

  // Locked branch name for managers / cashiers
  const userBranchName = useMemo(() => {
    const branchId = user?.branchId;
    if (!branchId) return t('ledgersPage.assignedBranch');
    const b = branches.find((item) => item._id === branchId);
    return b?.name || t('ledgersPage.assignedBranch');
  }, [user, branches, t]);

  // Table Columns
  const columns = [
    {
      key: 'name',
      label: t('ledgersPage.cols.name'),
      sortable: true,
      render: (val, row) => (
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs money font-bold shrink-0 shadow-sm">
            {(val?.[0] || 'C').toUpperCase()}
          </div>
          <div>
            <span className="font-semibold text-fg block">
              {val}
            </span>
            <SwitchedOffBadge customer={row} className="my-0.5" />
            {row.address && (
              <span className="text-[11px] text-muted block truncate max-w-[200px]">
                {row.address}
              </span>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'branchName',
      label: t('ledgersPage.cols.branch'),
      render: (val) => (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-fg/5 text-muted">
          {val}
        </span>
      ),
    },
    {
      key: 'phone',
      label: t('ledgersPage.cols.phone'),
      render: (val) => (
        <span className="money text-xs text-muted" dir="ltr">
          {val || '—'}
        </span>
      ),
    },
    {
      key: 'currentBalance',
      label: t('ledgersPage.cols.balance'),
      type: 'currency',
      align: 'right',
      sortable: true,
      render: (val, row) => {
        const balance = Number(val || 0);
        const isOverdue = row.isOverdue;

        return (
          <div className="flex flex-col items-end">
            <span
              className={`money text-sm font-bold tracking-tight ${
                isOverdue
                  ? 'text-danger'
                  : balance > 0
                    ? 'text-warning'
                    : 'text-success'
              }`}
            >
              <bdi dir="ltr">{fmtCurr(balance)}</bdi>
            </span>
            {isOverdue && (
              <span className="inline-flex items-center px-1.5 py-0.2 text-[10px] font-semibold bg-danger/10 text-danger border border-danger/25 rounded mt-0.5">
                {t('ledgersPage.overdue')}
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'lastTransactionDate',
      label: t('ledgersPage.cols.last'),
      render: (val, row) => (
        <div>
          <span className="text-xs text-fg block">
            {fmtd(val)}
          </span>
          {row.daysSince !== null && (
            <span
              className={`text-[11px] block money ${
                row.isOverdue
                  ? 'text-danger font-semibold'
                  : 'text-muted'
              }`}
            >
              {row.daysSince === 0
                ? t('ledgersPage.today')
                : row.daysSince === 1
                  ? t('ledgersPage.dayAgo')
                  : t('ledgersPage.daysAgo', { count: row.daysSince })}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      label: t('ledgersPage.cols.action'),
      align: 'center',
      render: (_, row) => (
        <div className="flex items-center justify-center gap-2">
          {canSendBalance(row.currentBalance) && (
            <Button
              variant="secondary"
              aria-label={t('slips.balance.actionFor', { name: row.name })}
              onClick={(e) => {
                e.stopPropagation(); // the row opens the statement
                setMessageTo({ name: row.name, phone: row.phone, balance: row.currentBalance, branchName: row.branchName === '—' ? '' : row.branchName, readAt });
              }}
            >
              {t('slips.balance.action')}
            </Button>
          )}
          <Link
            to={`/customers/${row._id}/ledger`}
            className="inline-flex min-h-touch items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-surface text-fg border border-border hover:bg-fg/5 transition-colors shadow-sm"
          >
            <span>{t('ledgersPage.view')}</span>
            <svg
              className="w-3.5 h-3.5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </Link>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
        {/* ── Page Header ────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-border">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-fg">
                {t('ledgersPage.title')}
              </h1>
              <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-fg/5 text-fg border border-border">
                {t('ledgersPage.badge')}
              </span>
            </div>
            <p className="text-xs text-muted mt-1">
              {t('ledgersPage.subtitle')}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <Button variant="secondary"
              onClick={fetchData}
              disabled={loading}
              title={t('ledgersPage.refreshTitle')}
            >
              <svg
                className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                />
              </svg>
              <span>{t('ledgersPage.refresh')}</span>
            </Button>
          </div>
        </div>

        {/* ── Summary StatCards ───────────────────────────────────────── */}
        {loading ? (
          <SkeletonCard count={3} className="grid grid-cols-1 sm:grid-cols-3 gap-4" />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <StatCard
            label={t('ledgersPage.stats.totalOutstanding')}
            value={<bdi dir="ltr">{fmtCurr(totalOutstandingCalc)}</bdi>}
            accentColor="warning"
            icon={
              <svg
                className="w-5 h-5 text-warning"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"
                />
              </svg>
            }
            secondaryStats={[
              {
                label: t('ledgersPage.stats.activeDebtors'),
                value: customersWithOverdueStatus.filter((c) => c.currentBalance > 0).length,
              },
              {
                label: t('ledgersPage.stats.totalAccounts'),
                value: customers.length,
              },
            ]}
          />

          <StatCard
            label={t('ledgersPage.stats.overdueTitle')}
            value={overdueCount}
            accentColor="danger"
            icon={
              <svg
                className="w-5 h-5 text-danger"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
            }
            secondaryStats={[
              {
                label: t('ledgersPage.stats.status'),
                value: overdueCount > 0 ? t('ledgersPage.stats.followUp') : t('ledgersPage.stats.allCurrent'),
              },
              {
                label: t('ledgersPage.stats.threshold'),
                value: t('ledgersPage.stats.thresholdValue'),
              },
            ]}
          />

          <StatCard
            label={t('ledgersPage.stats.collected')}
            value={<bdi dir="ltr">{fmtCurr(summaryData.totalCollectedThisMonth)}</bdi>}
            accentColor="success"
            icon={
              <svg
                className="w-5 h-5 text-success"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
            }
            secondaryStats={[
              {
                label: t('ledgersPage.stats.period'),
                value: formatMonthYear(new Date()),
              },
              {
                label: t('ledgersPage.stats.inflow'),
                value: t('ledgersPage.stats.recovered'),
              },
            ]}
          />
          </div>
        )}

        {/* ── Search & Filter Bar ─────────────────────────────────────── */}
        <div className="bg-surface-raised border border-border rounded-card p-4 shadow-card">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {/* Left Controls: Search + Branch */}
            <div className="flex flex-wrap items-center gap-3 flex-1">
              {/* Search input */}
              <SearchInput
                className="min-w-[240px] flex-1 sm:flex-initial"
                label={t('filters.searchCustomer')}
                placeholder={t('filters.customerOrPhone')}
                value={search}
                onChange={setSearch}
              />

              {/* Branch Dropdown: Selectable for Admin, Locked for Manager/Cashier */}
              {isAdmin ? (
                <BranchFilter
                  value={selectedBranch}
                  onChange={setSelectedBranch}
                  branches={branches.filter((b) => b.isActive)}
                  labelHidden
                />
              ) : isManagerOrCashier ? (
                <div className="flex items-center gap-1.5 px-3 py-2 rounded-md bg-fg/5 border border-border text-xs text-muted">
                  <svg
                    className="w-3.5 h-3.5 text-muted"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                    />
                  </svg>
                  <span className="truncate max-w-[150px] font-medium" title={userBranchName}>
                    {userBranchName}
                  </span>
                </div>
              ) : null}

              {/* Balance Status Filter Pills */}
              <div className="flex items-center bg-fg/5 p-0.5 rounded-md text-xs">
                <button
                  type="button"
                  onClick={() => setBalanceFilter('all')}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                    balanceFilter === 'all'
                      ? 'bg-surface-raised text-fg shadow-sm'
                      : 'text-muted hover:text-fg'
                  }`}
                >
                  {t('ledgersPage.filters.all', { count: customers.length })}
                </button>
                <button
                  type="button"
                  onClick={() => setBalanceFilter('balance')}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                    balanceFilter === 'balance'
                      ? 'bg-surface-raised text-warning shadow-sm'
                      : 'text-muted hover:text-fg'
                  }`}
                >
                  {t('ledgersPage.filters.balance')}
                </button>
                <button
                  type="button"
                  onClick={() => setBalanceFilter('overdue')}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                    balanceFilter === 'overdue'
                      ? 'bg-surface-raised text-danger shadow-sm'
                      : 'text-muted hover:text-fg'
                  }`}
                >
                  {t('ledgersPage.filters.overdue')}
                  {overdueCount > 0 && (
                    <span className="ms-1 px-1 py-0.2 bg-danger/10 text-danger rounded text-[10px] font-bold">
                      {overdueCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setBalanceFilter('settled')}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                    balanceFilter === 'settled'
                      ? 'bg-surface-raised text-success shadow-sm'
                      : 'text-muted hover:text-fg'
                  }`}
                >
                  {t('ledgersPage.filters.settled')}
                </button>
              </div>
            </div>

            {/* Right Controls: Sort Toggle */}
            <div className="flex items-center gap-2 shrink-0">
              <Button variant="secondary" className={highestFirst ? 'border-primary/25 bg-primary/10 text-primary' : undefined}
                type="button"
                onClick={() => setHighestFirst((prev) => !prev)}
                title={t('ledgersPage.filters.sortTitle')}
              >
                <svg
                  className="w-3.5 h-3.5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M3 4h13M3 8h9m-9 4h6m4 0l4-4m0 0l4 4m-4-4v12"
                  />
                </svg>
                <span>{highestFirst ? t('ledgersPage.filters.sortHigh') : t('ledgersPage.filters.sortAlpha')}</span>
              </Button>
            </div>
          </div>
        </div>

        {/* ── Customers DataTable ─────────────────────────────────────── */}
        {loadFailed && !loading ? (
          <FormError message={t('filters.loadCustomersFailed')} onRetry={fetchData} />
        ) : (
        <DataTable
          columns={columns}
          data={filteredCustomers}
          loading={loading}
          emptyMessage={t('ledgersPage.empty')}
          emptySubMessage={t('ledgersPage.emptyHint')}
          onRowClick={(row) => navigate(`/customers/${row._id}/ledger`)}
        />
        )}
        <BalanceMessageDialog customer={messageTo} onClose={() => setMessageTo(null)} />
    </div>
  );
}
