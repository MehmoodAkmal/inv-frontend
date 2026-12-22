import { useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';

import { useAuth } from '../context/AuthContext';
import { useCurrency, getCurrencySymbol, formatCurrency } from '../utils/currency';
import {
  getExpenses,
  createExpense,
  updateExpense,
  deleteExpense,
} from '../services/expenseService';
import { getBranches } from '../services/branchService';
import { FormError, NativeSelect, RowActions, Textarea } from '../design-system';
import { dayClosedInfo, messageText, parseServerError } from '../forms';
import { REASON_MAX, closedDayReasonError, dayClosedMessage } from './expenses/expenseFormRules';
import { BranchFilter, DateRangeFilter } from './filters/FilterParts';
import { rangeIsValid } from './filters/filterRules';
import { ExpenseCreateForm, ExpenseEditForm } from './expenses/ExpenseForms';

import {
  StatCard,
  DataTable,
  DashboardLayout,
  Modal,
  ConfirmDialog,
  Spinner,
} from '../components/ui';
import { formatDate, formatMonthYear } from '../utils/dates';

// ── Helpers ─────────────────────────────────────────────────────────────────
const fmtd = (d) => {
  if (!d) return '—';
  return formatDate(d);
};

const CATEGORIES = ['rent', 'utilities', 'transport', 'maintenance', 'supplies', 'misc'];

const CATEGORY_META = {
  rent: {
    color: '#3b82f6',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/50',
  },
  utilities: {
    color: '#eab308',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/50',
  },
  transport: {
    color: '#8b5cf6',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800/50',
  },
  maintenance: {
    color: '#f97316',
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/50',
  },
  supplies: {
    color: '#10b981',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/50',
  },
  misc: {
    color: '#64748b',
    badgeClass: 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-800/50 dark:text-slate-300 dark:border-slate-700/60',
  },
};

/** The shop owner's word for a category. Unknown ones show as they are. */
const categoryLabel = (t, category) =>
  CATEGORY_META[category] ? t(`expensesPage.cat.${category}`) : category || t('expensesPage.other');

function CategoryBadge({ category }) {
  const { t } = useTranslation();
  const meta = CATEGORY_META[category] || {
    badgeClass: 'bg-neutral-100 text-neutral-700 border-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700',
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${meta.badgeClass}`}
    >
      <span
        className="w-1.5 h-1.5 rounded-full me-1.5 shrink-0"
        style={{ backgroundColor: meta.color || '#94a3b8' }}
        aria-hidden="true"
      />
      {categoryLabel(t, category)}
    </span>
  );
}

// ── Chart Custom Tooltip ────────────────────────────────────────────────────
function ChartTooltip({ active, payload, currencySymbol }) {
  const { t } = useTranslation();
  if (!active || !payload || !payload.length) return null;
  const sym = currencySymbol || getCurrencySymbol();
  const item = payload[0];
  const data = item.payload;

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg p-2.5 shadow-xl text-xs space-y-1">
      <div className="flex items-center gap-2 font-semibold text-neutral-800 dark:text-neutral-200">
        <span
          className="w-2.5 h-2.5 rounded-full"
          style={{ backgroundColor: data.color || item.fill }}
        />
        <span>{data.name || data.category}</span>
      </div>
      <div className="text-neutral-600 dark:text-neutral-400 flex items-center justify-between gap-4">
        <span>{t('expensesPage.chart.total')}</span>
        <span dir="ltr" className="font-mono font-bold text-neutral-900 dark:text-neutral-100">
          {formatCurrency(data.amount || data.value, sym)}
        </span>
      </div>
      {data.percentage !== undefined && (
        <div className="text-neutral-500 dark:text-neutral-400 flex items-center justify-between gap-4 text-[11px]">
          <span>{t('expensesPage.chart.share')}</span>
          <span dir="ltr">{data.percentage}%</span>
        </div>
      )}
    </div>
  );
}

export default function Expenses() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { currencySymbol, fmtCurr } = useCurrency();
  const isAdmin = user?.role === 'admin';
  const isManager = user?.role === 'manager';

  // State
  const [expenses, setExpenses] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState(null);

  // Month-over-month stat calculations
  const [thisMonthTotal, setThisMonthTotal] = useState(0);
  const [lastMonthTotal, setLastMonthTotal] = useState(0);
  const [loadingMoM, setLoadingMoM] = useState(true);

  // Header Filters
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');
  const [filterBranch, setFilterBranch] = useState('');
  const [filterCategory, setFilterCategory] = useState('');

  // Reset to page 1 on filter changes
  useEffect(() => {
    setPage(1);
  }, [filterStartDate, filterEndDate, filterBranch, filterCategory]);

  // Chart View Toggle ('bar' | 'donut')
  const [chartView, setChartView] = useState('bar');

  // Add Expense Modal
  const [createOpen, setCreateOpen] = useState(false);

  // Edit Expense Modal (open while there is a target)
  const [editTarget, setEditTarget] = useState(null);

  // Delete Confirm Dialog
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  // Owner deleting from a closed day: the refusal, then a required reason
  const [deleteLock, setDeleteLock] = useState(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteReasonError, setDeleteReasonError] = useState(null);
  // A refusal of the delete, shown inside the dialog
  const [deleteError, setDeleteError] = useState(null);

  // Fetch branches for admin & lookup
  useEffect(() => {
    getBranches()
      .then((res) => {
        if (res.data?.success) {
          setBranches(res.data.data || []);
        }
      })
      .catch(() => {});
  }, []);

  // Manager's locked branch name
  const userBranchName = useMemo(() => {
    const branchId = user?.branchId;
    if (!branchId) return t('expensesPage.assignedBranch');
    const b = branches.find((item) => item._id === branchId);
    return b?.name || t('expensesPage.assignedBranch');
  }, [user, branches, t]);

  // Fetch Month-over-Month expenses
  const fetchMoMData = useCallback(async () => {
    setLoadingMoM(true);
    try {
      const now = new Date();
      const curYear = now.getFullYear();
      const curMonth = now.getMonth();

      const startThis = new Date(curYear, curMonth, 1).toISOString().slice(0, 10);
      const endThis = new Date(curYear, curMonth + 1, 0).toISOString().slice(0, 10);

      const startLast = new Date(curYear, curMonth - 1, 1).toISOString().slice(0, 10);
      const endLast = new Date(curYear, curMonth, 0).toISOString().slice(0, 10);

      const baseParams = {};
      if (isAdmin && filterBranch) {
        baseParams.branchId = filterBranch;
      }

      const [thisRes, lastRes] = await Promise.allSettled([
        getExpenses({ ...baseParams, startDate: startThis, endDate: endThis, limit: 200 }),
        getExpenses({ ...baseParams, startDate: startLast, endDate: endLast, limit: 200 }),
      ]);

      if (thisRes.status === 'fulfilled' && thisRes.value?.data?.success) {
        const thisList = thisRes.value.data.data || [];
        setThisMonthTotal(thisList.reduce((sum, e) => sum + (e.amount || 0), 0));
      }

      if (lastRes.status === 'fulfilled' && lastRes.value?.data?.success) {
        const lastList = lastRes.value.data.data || [];
        setLastMonthTotal(lastList.reduce((sum, e) => sum + (e.amount || 0), 0));
      }
    } catch {
      // Non-fatal if MoM calculation fails
    } finally {
      setLoadingMoM(false);
    }
  }, [isAdmin, filterBranch]);

  // Fetch main expenses list
  const fetchExpensesList = useCallback(async () => {
    // "To" before "from": the message shows under the date, nothing is asked.
    if (!rangeIsValid(filterStartDate, filterEndDate)) return;
    setLoading(true);
    setLoadFailed(false);
    try {
      const params = { page, limit: 20 };
      if (isAdmin && filterBranch) params.branchId = filterBranch;
      if (filterCategory) params.category = filterCategory;
      if (filterStartDate) params.startDate = filterStartDate;
      if (filterEndDate) params.endDate = filterEndDate;

      const res = await getExpenses(params);
      if (res.data?.success) {
        setExpenses(res.data.data || []);
        setPagination(res.data.pagination || null);
      }
    } catch (err) {
      console.error('fetchExpenses error:', err);
      // Shown above the table, with "Try again"
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [isAdmin, filterBranch, filterCategory, filterStartDate, filterEndDate, page]);

  useEffect(() => {
    fetchExpensesList();
  }, [fetchExpensesList]);

  useEffect(() => {
    fetchMoMData();
  }, [fetchMoMData]);

  // Derived StatCard Calculations
  const momChange = useMemo(() => {
    if (lastMonthTotal > 0) {
      const diff = ((thisMonthTotal - lastMonthTotal) / lastMonthTotal) * 100;
      return {
        value: `${diff > 0 ? '+' : ''}${diff.toFixed(1)}%`,
        direction: diff > 0 ? 'up' : diff < 0 ? 'down' : 'neutral',
        raw: diff,
      };
    }
    if (thisMonthTotal > 0) {
      return { value: '+100%', direction: 'up', raw: 100 };
    }
    return { value: '0.0%', direction: 'neutral', raw: 0 };
  }, [thisMonthTotal, lastMonthTotal]);

  // Category aggregations for chart and Top Category card
  const categoryBreakdown = useMemo(() => {
    const map = {};
    CATEGORIES.forEach((c) => {
      map[c] = 0;
    });

    expenses.forEach((e) => {
      const cat = e.category || 'misc';
      map[cat] = (map[cat] || 0) + (e.amount || 0);
    });

    const total = Object.values(map).reduce((s, v) => s + v, 0);

    const items = Object.entries(map).map(([cat, amt]) => {
      const meta = CATEGORY_META[cat] || {};
      const pct = total > 0 ? ((amt / total) * 100).toFixed(1) : '0.0';
      return {
        category: cat,
        name: categoryLabel(t, cat),
        amount: Math.round(amt * 100) / 100,
        value: Math.round(amt * 100) / 100,
        percentage: pct,
        color: meta.color || '#64748b',
      };
    });

    // Sort highest amount first
    items.sort((a, b) => b.amount - a.amount);
    return { items, total };
  }, [expenses, t]);

  const topCategory = useMemo(() => {
    const sorted = [...categoryBreakdown.items].filter((i) => i.amount > 0);
    if (!sorted.length) return null;
    return sorted[0];
  }, [categoryBreakdown.items]);

  // ── Create / Edit ─────────────────────────────────────────────────────────
  // The forms (ExpenseForms.jsx) show their own errors; here only success.
  const categoryOptions = CATEGORIES.map((c) => ({ value: c, label: categoryLabel(t, c) }));

  const openCreateModal = () => setCreateOpen(true);

  const afterCreate = () => {
    toast.success(t('expensesPage.toast.created'));
    setCreateOpen(false);
    fetchExpensesList();
    fetchMoMData();
  };

  const openEditModal = (exp, e) => {
    e?.stopPropagation();
    setEditTarget(exp);
  };

  const afterEdit = () => {
    toast.success(t('expensesPage.toast.updated'));
    setEditTarget(null);
    fetchExpensesList();
    fetchMoMData();
  };

  // ── Delete Handlers ───────────────────────────────────────────────────────
  const openDeleteDialog = (exp, e) => {
    e?.stopPropagation();
    setDeleteTarget(exp);
    setDeleteLock(null);
    setDeleteReason('');
    setDeleteReasonError(null);
    setDeleteError(null);
    setConfirmOpen(true);
  };

  const handleDeleteSubmit = async () => {
    if (!deleteTarget) return;
    // The day is closed and the owner may change it: a reason is needed first
    let body;
    if (deleteLock?.canOverride) {
      const problem = closedDayReasonError(deleteReason);
      if (problem) {
        setDeleteReasonError(problem);
        return;
      }
      body = { closedDayReason: deleteReason.trim() };
    }
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await deleteExpense(deleteTarget._id, body);
      if (!res.data?.success) throw Object.assign(new Error('Delete refused'), { response: res });
      toast.success(t('expensesPage.toast.deleted'));
      setConfirmOpen(false);
      setDeleteTarget(null);
      setDeleteLock(null);
      fetchExpensesList();
      fetchMoMData();
    } catch (err) {
      const lock = dayClosedInfo(err);
      if (lock?.canOverride) {
        // Keep the dialog open and ask the owner why
        setDeleteLock(lock);
        setDeleteReasonError(null);
        return;
      }
      const reasonProblem = parseServerError(err, { fieldNames: ['closedDayReason'] }).fieldErrors.closedDayReason;
      if (deleteLock && reasonProblem) {
        setDeleteReasonError(reasonProblem);
        return;
      }
      // Yes/no confirm, no fields: the problem shows inside the dialog.
      console.error('deleteExpense error:', err);
      setDeleteError(
        lock
          ? messageText(t, dayClosedMessage(lock, i18n.language))
          : err.response?.data?.message || t('expensesPage.delete.failed')
      );
    } finally {
      setDeleting(false);
    }
  };

  // Check if current user has rights to edit an expense
  const canEditExpense = (exp) => {
    if (isAdmin) return true;
    if (isManager) {
      const createdById = exp.createdBy?._id ?? exp.createdBy;
      return String(createdById) === String(user?.id);
    }
    return false;
  };

  // DataTable Columns
  const columns = [
    {
      key: 'date',
      label: t('expensesPage.cols.date'),
      sortable: true,
      render: (val, row) => (
        <span className="flex flex-col items-start gap-0.5">
          <span className="text-xs font-medium text-neutral-800 dark:text-neutral-200">
            {fmtd(val)}
          </span>
          {row.afterDayClose && (
            <span
              className="inline-flex items-center rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-[11px] font-medium text-warning"
              title={row.closedDayReason || undefined}
              data-testid="after-close-chip"
            >
              {t('dayLock.afterClose')}
            </span>
          )}
        </span>
      ),
    },
    {
      key: 'branchId',
      label: t('expensesPage.cols.branch'),
      render: (val, row) => {
        let name = '—';
        if (row.branchId?.name) {
          name = row.branchId.name;
        } else if (val) {
          const bid = val?._id ?? val;
          const match = branches.find((b) => b._id === bid);
          if (match) name = match.name;
        }
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300">
            {name}
          </span>
        );
      },
    },
    {
      key: 'category',
      label: t('expensesPage.cols.category'),
      align: 'center',
      render: (val) => <CategoryBadge category={val} />,
    },
    {
      key: 'description',
      label: t('expensesPage.cols.description'),
      render: (val) => (
        <span
          className="text-xs text-neutral-600 dark:text-neutral-300 max-w-[220px] truncate block"
          title={val || ''}
        >
          {val || <span className="text-neutral-400 dark:text-neutral-600 italic">—</span>}
        </span>
      ),
    },
    {
      key: 'amount',
      label: t('expensesPage.cols.amount'),
      type: 'currency',
      align: 'right',
      sortable: true,
      render: (val) => (
        <span dir="ltr" className="font-mono text-sm font-bold text-neutral-900 dark:text-neutral-100">
          {fmtCurr(val)}
        </span>
      ),
    },
    {
      key: 'createdBy',
      label: t('expensesPage.cols.recordedBy'),
      render: (val) => {
        if (!val) return <span className="text-xs text-neutral-400">—</span>;
        const name = typeof val === 'object' ? `${val.firstName || ''} ${val.lastName || ''}`.trim() : t('expensesPage.staff');
        return <span className="text-xs text-neutral-600 dark:text-neutral-300">{name || t('expensesPage.staff')}</span>;
      },
    },
    {
      key: 'actions',
      label: t('expensesPage.cols.actions'),
      render: (_, row) => (
        <div className="-my-2.5 flex justify-end">
          <RowActions
            name={row.description || (row.category ? categoryLabel(t, row.category) : '')}
            actions={[
              {
                // Enabled for admin, or for the manager who created it
                id: 'edit',
                label: t('rowActions.expense.edit'),
                icon: 'edit',
                hidden: !canEditExpense(row),
                onSelect: () => openEditModal(row),
              },
              {
                // Admin only: hidden completely for managers per role rules
                id: 'delete',
                label: t('rowActions.expense.delete'),
                icon: 'delete',
                danger: true,
                hidden: !isAdmin,
                onSelect: () => openDeleteDialog(row),
              },
            ]}
          />
        </div>
      ),
    },
  ];

  return (
    <DashboardLayout>
      <div className="space-y-6">
        {/* ── Page Header ────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-neutral-200/80 dark:border-neutral-800">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-white">
                {t('expensesPage.title')}
              </h1>
              <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-brand-50 text-brand-800 dark:bg-brand-900/60 dark:text-brand-accent border border-brand-200/60 dark:border-brand-700/50">
                {t('expensesPage.badge')}
              </span>
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              {t('expensesPage.subtitle')}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold bg-brand-900 dark:bg-brand-800 text-brand-accent border border-brand-700 hover:bg-brand-950 transition-all shadow-sm"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
              <span>{t('expensesPage.add')}</span>
            </button>
          </div>
        </div>

        {/* ── Summary StatCards ───────────────────────────────────────── */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <StatCard
            label={t('expensesPage.stats.totalMonth')}
            value={fmtCurr(thisMonthTotal)}
            accentColor="warning"
            icon={
              <svg className="w-5 h-5 text-amber-600 dark:text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z" />
              </svg>
            }
            secondaryStats={[
              {
                label: t('expensesPage.stats.period'),
                value: formatMonthYear(new Date()),
              },
              {
                label: t('expensesPage.stats.branchScope'),
                value: isAdmin && !filterBranch ? t('expensesPage.stats.allBranches') : userBranchName,
              },
            ]}
          />

          <StatCard
            label={t('expensesPage.stats.topCategory')}
            value={
              topCategory ? `${topCategory.name}` : t('expensesPage.stats.none')
            }
            accentColor="brand"
            icon={
              <svg className="w-5 h-5 text-brand-700 dark:text-brand-accent" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
              </svg>
            }
            secondaryStats={[
              {
                label: t('expensesPage.stats.topAmount'),
                value: topCategory ? fmtCurr(topCategory.amount) : fmtCurr(0),
              },
              {
                label: t('expensesPage.stats.share'),
                value: <bdi dir="ltr">{topCategory ? `${topCategory.percentage}%` : '0%'}</bdi>,
              },
            ]}
          />

          <StatCard
            label={t('expensesPage.stats.mom')}
            value={loadingMoM ? '…' : momChange.value}
            trend={
              loadingMoM
                ? undefined
                : {
                    value: momChange.value,
                    direction: momChange.direction,
                  }
            }
            accentColor={momChange.raw > 0 ? 'danger' : momChange.raw < 0 ? 'success' : 'neutral'}
            icon={
              <svg className="w-5 h-5 text-neutral-600 dark:text-neutral-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
              </svg>
            }
            secondaryStats={[
              {
                label: t('expensesPage.stats.lastMonth'),
                value: fmtCurr(lastMonthTotal),
              },
              {
                label: t('expensesPage.stats.currentMonth'),
                value: fmtCurr(thisMonthTotal),
              },
            ]}
          />
        </div>

        {/* ── Filter Bar ─────────────────────────────────────────────── */}
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-card px-4 py-3 shadow-card">
          <div className="flex flex-wrap items-start gap-2">

            {/* Date Range inline */}
            <DateRangeFilter
              from={filterStartDate}
              to={filterEndDate}
              onFromChange={setFilterStartDate}
              onToChange={setFilterEndDate}
              labelHidden
            />

            {/* Divider */}
            <span className="mt-3 h-5 w-px bg-neutral-200 dark:bg-neutral-700 hidden sm:block" />

            {/* Branch Filter */}
            {isAdmin ? (
              <BranchFilter
                value={filterBranch}
                onChange={setFilterBranch}
                branches={branches.filter((b) => b.isActive)}
                labelHidden
                className="w-44"
              />
            ) : (
              <span className="text-xs text-neutral-600 dark:text-neutral-300 font-medium truncate max-w-[130px]" title={userBranchName}>
                {userBranchName}
              </span>
            )}

            {/* Category Filter */}
            <NativeSelect
              label={t('filters.category')}
              labelHidden
              className="w-44"
              value={filterCategory}
              onChange={setFilterCategory}
              options={[
                { value: '', label: t('filters.allCategories') },
                ...CATEGORIES.map((c) => ({ value: c, label: categoryLabel(t, c) })),
              ]}
            />

            {/* Reset Filters */}
            {(filterStartDate || filterEndDate || filterBranch || filterCategory) && (
              <button
                type="button"
                onClick={() => {
                  setFilterStartDate('');
                  setFilterEndDate('');
                  setFilterBranch('');
                  setFilterCategory('');
                }}
                className="mt-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors border border-rose-200 dark:border-rose-800/50"
              >
                {t('filters.clear')}
              </button>
            )}

            {/* Spacer + Results Count */}
            <div className="ms-auto mt-3 text-[11px] text-neutral-400 font-mono">
              <bdi dir="ltr">{expenses.length}</bdi> {expenses.length === 1 ? t('expensesPage.record') : t('expensesPage.records')}
            </div>
          </div>
        </div>

        {/* ── Category Breakdown Chart ────────────────────────────────── */}
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-card p-5 shadow-card">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100 tracking-tight">
                {t('expensesPage.chart.title')}
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                {t('expensesPage.chart.subtitle')}
              </p>
            </div>

            {/* Toggle Bar vs Donut */}
            <div className="flex items-center bg-neutral-100 dark:bg-neutral-800 p-0.5 rounded-md text-xs self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setChartView('bar')}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                  chartView === 'bar'
                    ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-sm'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                }`}
              >
                {t('expensesPage.chart.bar')}
              </button>
              <button
                type="button"
                onClick={() => setChartView('donut')}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                  chartView === 'donut'
                    ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-sm'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                }`}
              >
                {t('expensesPage.chart.donut')}
              </button>
            </div>
          </div>

          {loading ? (
            <div className="h-60 flex items-center justify-center">
              <Spinner size="lg" className="text-brand-800 dark:text-brand-accent" />
            </div>
          ) : categoryBreakdown.total === 0 ? (
            <div className="h-44 flex flex-col items-center justify-center text-neutral-400 dark:text-neutral-600">
              <svg className="w-10 h-10 mb-2 opacity-40" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z" />
              </svg>
              <p className="text-xs">{t('expensesPage.chart.empty')}</p>
            </div>
          ) : chartView === 'bar' ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={categoryBreakdown.items}
                  layout="vertical"
                  margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="currentColor" className="text-neutral-200 dark:text-neutral-800" />
                  <XAxis
                    type="number"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 11, fill: '#888888' }}
                    tickFormatter={(v) => {
                      const s = currencySymbol || '$';
                      const sp = s.length > 1 ? ' ' : '';
                      return `${s}${sp}${v}`;
                    }}
                  />
                  <YAxis
                    dataKey="name"
                    type="category"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 11, fill: '#888888' }}
                    width={90}
                  />
                  <Tooltip content={<ChartTooltip currencySymbol={currencySymbol} />} />
                  <Bar dataKey="amount" radius={[0, 4, 4, 0]}>
                    {categoryBreakdown.items.map((entry, idx) => (
                      <Cell key={`cell-${idx}`} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row items-center justify-around gap-6 h-64">
              <div className="h-56 w-56 relative">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryBreakdown.items.filter((i) => i.amount > 0)}
                      dataKey="amount"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={80}
                      paddingAngle={2}
                    >
                      {categoryBreakdown.items.map((entry, idx) => (
                        <Cell key={`pie-cell-${idx}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip currencySymbol={currencySymbol} />} />
                  </PieChart>
                </ResponsiveContainer>
                {/* Center Total in Donut */}
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-[10px] uppercase font-bold text-neutral-400">{t('expensesPage.chart.centerTotal')}</span>
                  <span className="font-mono text-sm font-bold text-neutral-900 dark:text-white" dir="ltr">
                    {fmtCurr(categoryBreakdown.total)}
                  </span>
                </div>
              </div>

              {/* Legend Badges List */}
              <div className="grid grid-cols-2 gap-2 text-xs max-w-sm w-full">
                {categoryBreakdown.items.map((item) => (
                  <div key={item.category} className="flex items-center justify-between p-2 rounded-md bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-100 dark:border-neutral-800">
                    <div className="flex items-center gap-2 truncate">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                      <span className="text-neutral-700 dark:text-neutral-300 font-medium truncate">
                        {item.name}
                      </span>
                    </div>
                    <span className="font-mono font-semibold text-neutral-900 dark:text-neutral-100 ms-2" dir="ltr">
                      {fmtCurr(item.amount)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* ── Expenses DataTable ──────────────────────────────────────── */}
        <FormError message={loadFailed ? t('expenseForms.loadFailed') : null} onRetry={fetchExpensesList} />
        <DataTable
          columns={columns}
          data={expenses}
          loading={loading}
          emptyMessage={t('expensesPage.empty')}
          emptySubMessage={t('expensesPage.emptySub')}
          pagination={pagination}
          onPageChange={setPage}
        />

        {/* ── Add Expense Modal ───────────────────────────────────────── */}
        <Modal
          isOpen={createOpen}
          onClose={() => setCreateOpen(false)}
          title={t('expensesPage.modal.create')}
        >
          <ExpenseCreateForm
            isAdmin={isAdmin}
            branches={branches}
            userBranchId={user?.branchId}
            userBranchName={userBranchName}
            categories={categoryOptions}
            onSave={createExpense}
            onSaved={afterCreate}
            onCancel={() => setCreateOpen(false)}
          />
        </Modal>

        {/* ── Edit Expense Modal ────────────────────────────────────────── */}
        <Modal
          isOpen={Boolean(editTarget)}
          onClose={() => setEditTarget(null)}
          title={t('expensesPage.modal.edit')}
        >
          <ExpenseEditForm
            expense={editTarget}
            categories={categoryOptions}
            onSave={(body) => updateExpense(editTarget._id, body)}
            onSaved={afterEdit}
            onCancel={() => setEditTarget(null)}
          />
        </Modal>

        {/* ── Delete Confirmation Dialog ────────────────────────────────── */}
        <ConfirmDialog
          isOpen={confirmOpen}
          onClose={() => !deleting && setConfirmOpen(false)}
          onConfirm={handleDeleteSubmit}
          loading={deleting}
          title={t('expensesPage.delete.title')}
          message={t('expensesPage.delete.message', {
            category: deleteTarget?.category ? categoryLabel(t, deleteTarget.category).toLowerCase() : '',
            amount: `\u2066${fmtCurr(deleteTarget?.amount)}\u2069`,
          })}
        >
          <FormError message={deleteError} />
          {deleteLock?.canOverride ? (
            <div className="space-y-2" data-testid="delete-closed-day">
              <p role="alert" className="text-sm font-medium text-warning">
                {messageText(t, dayClosedMessage(deleteLock, i18n.language))}
              </p>
              <Textarea
                label={t('dayLock.reasonLabel')}
                required
                maxLength={REASON_MAX}
                showCount
                hint={t('dayLock.reasonHint')}
                value={deleteReason}
                onChange={(e) => {
                  setDeleteReason(e.target.value);
                  setDeleteReasonError(null);
                }}
                error={messageText(t, deleteReasonError)}
              />
            </div>
          ) : null}
        </ConfirmDialog>
      </div>
    </DashboardLayout>
  );
}
