import { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { noticeIfSavedLate, savedEntry } from './dayclose/afterCloseNotice';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';

import { useAuth } from '../context/AuthContext';
import { useBusinessName } from '../utils/useBusinessName';
import { getCustomerLedger, recordPayment } from '../services/paymentService';
import MoneyAccountPicker from './accounts/MoneyAccountPicker';
import { accountField } from '../services/moneyAccountService';
import { getSales } from '../services/saleService';

import {
  Badge,
  DataTable,
  Modal,
  Spinner,
} from '../components/ui';
import {
  Button,
  FormError,
  Input as DsInput,
  MoneyInput,
  NativeSelect,
} from '../design-system';
import { useForm } from '../forms';
import {
  assertOk,
  noteRule,
  overpaymentMessage,
  paymentAmountRule,
} from './customers/customerFormRules';
import { lowersBalance, ledgerTypeLabel } from '../utils/ledgerTypes';
import WriteOffDialog from './customers/WriteOffDialog';
import { canWriteOff } from './customers/writeOffRules';
import { useCurrency, getCurrencySymbol } from '../utils/currency';
import { exportToCsv } from '../utils/exportCsv';
import { formatDate, formatDateTime } from '../utils/dates';

// ── Helpers ─────────────────────────────────────────────────────────────────
const fmt = (n) =>
  Number(n ?? 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const fmtd = (d) => {
  if (!d) return '—';
  return formatDateTime(d);
};

const fmtdShort = (d) => {
  if (!d) return '';
  return formatDate(d);
};

// ── Custom Tooltip for Recharts ─────────────────────────────────────────────
function StatementChartTooltip({ active, payload }) {
  const { t } = useTranslation();
  if (!active || !payload || !payload.length) return null;
  const data = payload[0]?.payload;
  if (!data) return null;

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg p-3 shadow-xl text-xs space-y-1 z-50">
      <div className="flex items-center justify-between gap-4 border-b border-neutral-100 dark:border-neutral-800 pb-1">
        <span className="font-semibold text-neutral-800 dark:text-neutral-200">{data.formattedDate}</span>
        <span
          className={`inline-flex px-1.5 py-0.2 rounded text-[10px] font-bold uppercase ${
            data.kind === 'payment'
              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
              : data.kind === 'return'
                ? 'bg-info/10 text-info'
              : data.kind === 'writeoff'
                ? 'bg-warning/10 text-warning'
              : data.kind === 'writeoff_reversal'
                ? 'bg-danger/10 text-danger'
              : data.kind === 'sale'
                ? 'bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300'
                : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600'
          }`}
        >
          {data.type}
        </span>
      </div>
      {data.amount !== undefined && (
        <div className="flex items-center justify-between gap-4 text-neutral-600 dark:text-neutral-400">
          <span>{t('statementPage.chart.tooltipAmount')}</span>
          <span className="font-mono font-medium text-neutral-900 dark:text-neutral-100" dir="ltr">
            {getCurrencySymbol()} {fmt(data.amount)}
          </span>
        </div>
      )}
      <div className="flex items-center justify-between gap-4 text-neutral-600 dark:text-neutral-400">
        <span>{t('statementPage.chart.tooltipBalance')}</span>
        <span className="font-mono font-bold text-brand-800 dark:text-brand-accent" dir="ltr">
          {getCurrencySymbol()} {fmt(data.balanceAfter)}
        </span>
      </div>
    </div>
  );
}

// ── Record payment form (inside the modal) ──────────────────────────────────
// Errors show under the field (overpayment under the amount) or in FormError
// above the buttons; only success is a toast (done by onDone).
function StatementPaymentForm({
  customerId,
  branchId,
  branchName,
  balance,
  currencySymbol,
  customerSales,
  loadingSales,
  onDone,
  onCancel,
}) {
  const { formatCurrency: fmtCurr } = useCurrency();
  const { t } = useTranslation();
  const { field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: { amount: '', referenceSaleId: '', note: '', moneyAccountId: '' },
    validate: { amount: paymentAmountRule(balance, fmtCurr), note: noteRule },
    onSubmit: async (values, { setFieldError, setFormError }) => {
      if (!branchId) {
        setFormError('customerForms.noBranch');
        return;
      }
      let res;
      try {
        res = assertOk(
          await recordPayment({
            customerId,
            branchId,
            amount: Number(values.amount),
            note: values.note.trim() || null,
            referenceSaleId: values.referenceSaleId || null,
            ...accountField('moneyAccountId', values.moneyAccountId),
          })
        );
      } catch (err) {
        const over = overpaymentMessage(err, fmtCurr);
        if (over) {
          setFieldError('amount', over);
          return;
        }
        throw err;
      }
      onDone(savedEntry(res?.data?.data)); // data: { entry, currentBalance }
    },
  });

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {/* Balance Overview in Modal */}
      <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-700/60 rounded-lg flex items-center justify-between">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
            {t('statementPage.form.outstanding')}
          </span>
          <p className="font-mono text-lg font-bold text-rose-600 dark:text-rose-400">
            <bdi dir="ltr">{fmtCurr(balance)}</bdi>
          </p>
        </div>
        <div className="text-end">
          <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
            {t('statementPage.form.branch')}
          </span>
          <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
            {branchName || t('statementPage.assignedBranch')}
          </p>
        </div>
      </div>

      <MoneyInput
        label={t('statementPage.form.amount', { symbol: currencySymbol })}
        required
        autoFocus
        placeholder="0.00"
        {...field('amount')}
      />

      {loadingSales ? (
        <div className="flex items-center gap-2 text-xs text-neutral-400 py-1">
          <Spinner size="sm" />
          <span>{t('statementPage.form.loadingSales')}</span>
        </div>
      ) : (
        <NativeSelect
          label={t('statementPage.form.reference')}
          hint={t('statementPage.form.referenceHint')}
          placeholder={t('statementPage.form.referencePh')}
          options={customerSales.map((sale) => ({
            value: sale._id,
            label: `#INV-${sale._id.slice(-6).toUpperCase()} — ${fmtCurr(sale.totalAmount)} (${fmtdShort(sale.createdAt)})`,
          }))}
          {...field('referenceSaleId')}
        />
      )}

      <MoneyAccountPicker
        branchId={branchId}
        label={t('moneyAccounts.picker.receivedIn')}
        {...field('moneyAccountId')}
      />

      <DsInput
        label={t('statementPage.form.note')}
        maxLength={500}
        placeholder={t('statementPage.form.notePh')}
        {...field('note')}
      />

      <FormError ref={formErrorRef} message={formError} />
      <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-neutral-100 dark:border-neutral-800">
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          {t('statementPage.form.cancel')}
        </Button>
        <Button type="submit" loading={submitting}>
          {t('statementPage.form.record')}
        </Button>
      </div>
    </form>
  );
}

export default function CustomerStatement() {
  const { t } = useTranslation();
  const { id: customerId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const businessName = useBusinessName({ organizationId: user?.organizationId });
  const { symbol: currencySymbol, formatCurrency: fmtCurr } = useCurrency();

  const isAdmin = user?.role === 'admin';
  const canRecordPayment = ['admin', 'manager', 'cashier'].includes(user?.role);

  // Statement Data State
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [customer, setCustomer] = useState(null);
  const [entries, setEntries] = useState([]);

  // Sort toggle for ledger entries (true = oldest first / chronological; false = newest first)
  const [chronologicalOrder, setChronologicalOrder] = useState(true);

  // Write off the balance (owner only)
  const [writeOffOpen, setWriteOffOpen] = useState(false);

  // Modal State for Recording Payment
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [customerSales, setCustomerSales] = useState([]);
  const [loadingSales, setLoadingSales] = useState(false);

  // Fetch full ledger for customer
  const fetchLedger = useCallback(async () => {
    if (!customerId) return;
    setLoading(true);
    setLoadFailed(false);
    try {
      // Fetch up to 200 chronological entries for full statement and chart history
      const res = await getCustomerLedger(customerId, { limit: 200 });
      if (res.data?.success) {
        const d = res.data.data;
        setCustomer(d.customer);
        setEntries(d.entries || []);
      } else {
        setLoadFailed(true);
      }
    } catch {
      // Shown at the top of the page, with "Try again"
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [customerId]);

  useEffect(() => {
    fetchLedger();
  }, [fetchLedger]);

  // When opening the payment modal, fetch customer's credit sales for optional reference linking
  const handleOpenPayModal = useCallback(async () => {
    setPayModalOpen(true);

    if (customerId) {
      setLoadingSales(true);
      try {
        const res = await getSales({ customerId, limit: 50 });
        if (res.data?.success) {
          setCustomerSales(res.data.data || []);
        }
      } catch {
        // Optional reference sale fetch failure is non-fatal
      } finally {
        setLoadingSales(false);
      }
    }
  }, [customerId]);

  // Branch for the payment: the owner uses the customer's branch, staff their own
  const paymentBranchId = isAdmin
    ? (customer?.branchId?._id ?? customer?.branchId ?? user?.branchId)
    : user?.branchId;

  const afterPayment = (entry) => {
    toast.success(t('statementPage.paymentRecorded'));
    noticeIfSavedLate(entry);
    setPayModalOpen(false);
    // Refresh customer ledger and balance
    fetchLedger();
  };

  // Chart data: Chronological points with date and balanceAfter
  const chartData = useMemo(() => {
    if (!entries.length) {
      if (customer && customer.openingBalance !== undefined) {
        return [
          {
            index: 0,
            date: customer.createdAt || new Date().toISOString(),
            formattedDate: fmtdShort(customer.createdAt),
            type: t('statementPage.opening'),
            amount: 0,
            balanceAfter: customer.openingBalance || 0,
          },
        ];
      }
      return [];
    }

    // Sort entries strictly oldest first for the chart time-series
    const chronological = [...entries].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );

    const points = [];

    // Add opening balance start point if exists
    if (customer && customer.openingBalance !== undefined && customer.openingBalance > 0) {
      points.push({
        index: 0,
        date: customer.createdAt || chronological[0]?.createdAt,
        formattedDate: fmtdShort(customer.createdAt || chronological[0]?.createdAt),
        type: t('statementPage.opening'),
        amount: customer.openingBalance,
        balanceAfter: customer.openingBalance,
      });
    }

    chronological.forEach((entry) => {
      points.push({
        index: points.length + 1,
        date: entry.createdAt,
        formattedDate: fmtdShort(entry.createdAt),
        fullDate: fmtd(entry.createdAt),
        kind: entry.type,
        type: ledgerTypeLabel(entry.type || 'sale'),
        amount: entry.amount,
        balanceAfter: entry.balanceAfter,
      });
    });

    return points;
  }, [entries, customer, t]);

  // Sorted entries for data table display
  const displayEntries = useMemo(() => {
    const list = [...entries];
    return list.sort((a, b) => {
      const tA = new Date(a.createdAt).getTime();
      const tB = new Date(b.createdAt).getTime();
      return chronologicalOrder ? tA - tB : tB - tA;
    });
  }, [entries, chronologicalOrder]);

  const handleExportStatement = () => {
    // The button is disabled when there is nothing to export
    if (!displayEntries || displayEntries.length === 0) return;
    const headers = ['date', 'type', 'reference', 'amount', 'balance', 'note'].map((k) => t(`statementPage.csv.${k}`));
    const rows = displayEntries.map((r) => {
      let ref = r.type === 'writeoff' || r.type === 'writeoff_reversal' ? '—' : t('statementPage.csv.direct');
      if (r.referenceSaleId) {
        const saleId = r.referenceSaleId?._id || r.referenceSaleId;
        ref = `INV-${String(saleId).slice(-6).toUpperCase()}`;
      }
      return [
        r.createdAt ? formatDateTime(r.createdAt) : '—',
        r.type ? ledgerTypeLabel(r.type) : '—',
        ref,
        `${lowersBalance(r.type) ? '-' : '+'}${r.amount || 0}`,
        r.balanceAfter !== undefined ? r.balanceAfter : 0,
        r.note || '—',
      ];
    });
    const safeCust = (customer?.name || 'Customer').replace(/[^a-zA-Z0-9_-]/g, '_');
    exportToCsv(`statement-${safeCust}-${new Date().toISOString().slice(0, 10)}.csv`, {
      headers,
      rows,
    });
    toast.success(t('statementPage.exported'));
  };

  const handlePrintStatement = () => {
    window.print();
  };

  // Columns for chronological DataTable
  const tableColumns = [
    {
      key: 'createdAt',
      label: t('statementPage.cols.date'),
      render: (val) => (
        <span className="text-xs text-neutral-800 dark:text-neutral-200">
          {fmtd(val)}
        </span>
      ),
    },
    {
      key: 'type',
      label: t('statementPage.cols.type'),
      align: 'center',
      render: (val) => {
        const isPayment = val === 'payment';
        if (val === 'return' || val === 'writeoff') {
          return <Badge variant="warning" label={ledgerTypeLabel(val)} dot />;
        }
        if (val === 'writeoff_reversal') {
          return <Badge variant="danger" label={ledgerTypeLabel(val)} dot />;
        }
        return (
          <Badge
            variant={isPayment ? 'success' : 'info'}
            label={ledgerTypeLabel(isPayment ? 'payment' : 'sale')}
            dot
          />
        );
      },
    },
    {
      key: 'reference',
      label: t('statementPage.cols.reference'),
      render: (_, row) => {
        if (row.referenceSaleId) {
          const saleId = row.referenceSaleId?._id || row.referenceSaleId;
          const shortId = String(saleId).slice(-6).toUpperCase();
          return (
            <span
              className="inline-flex items-center gap-1 font-mono text-xs text-brand-800 dark:text-brand-accent font-semibold"
              title={t('statementPage.saleRef', { id: saleId })}
            >
              #INV-{shortId}
            </span>
          );
        }
        if (row.type === 'payment') {
          return (
            <span className="text-xs text-neutral-400 dark:text-neutral-500 italic">
              {t('statementPage.direct')}
            </span>
          );
        }
        return <span className="text-xs text-neutral-400 dark:text-neutral-500">—</span>;
      },
    },
    {
      key: 'amount',
      label: t('statementPage.cols.amount'),
      type: 'currency',
      align: 'right',
      render: (val, row) => {
        const isPayment = lowersBalance(row.type);
        const tone =
          row.type === 'writeoff'
            ? 'text-warning'
            : row.type === 'writeoff_reversal'
              ? 'text-danger'
              : isPayment
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-neutral-900 dark:text-neutral-100';
        return (
          <span className={`font-mono text-sm font-bold ${tone}`} dir="ltr">
            {isPayment ? '−' : '+'}{fmtCurr(val)}
          </span>
        );
      },
    },
    {
      key: 'balanceAfter',
      label: t('statementPage.cols.balance'),
      type: 'currency',
      align: 'right',
      render: (val) => {
        const bal = Number(val || 0);
        return (
          <span
            className={`font-mono text-sm font-bold ${
              bal > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            <bdi dir="ltr">{fmtCurr(bal)}</bdi>
          </span>
        );
      },
    },
    {
      key: 'note',
      label: t('statementPage.cols.note'),
      render: (val, row) => (
        <div className="max-w-[180px] truncate text-xs">
          {val ? (
            <span className="text-neutral-700 dark:text-neutral-300 block truncate" title={val}>
              {val}
            </span>
          ) : (
            <span className="text-neutral-400 dark:text-neutral-500">—</span>
          )}
          {row.createdBy && (
            <span className="text-[10px] text-neutral-400 dark:text-neutral-500 block">
              {t('statementPage.by', { name: `${row.createdBy.firstName} ${row.createdBy.lastName}` })}
            </span>
          )}
        </div>
      ),
    },
  ];

  const currentBal = customer?.currentBalance ?? 0;

  return (
    <div>
      {/* Printed paper only: a div, because the print styles hide <header> */}
      {businessName && (
        <div className="mb-4 hidden text-center text-title font-bold print:block" dir="auto">
          {businessName}
        </div>
      )}
      <div className="space-y-6">
        {/* ── Breadcrumb & Nav Header ───────────────────────────────── */}
        <div className="flex items-center justify-between pb-2 border-b border-neutral-200/80 dark:border-neutral-800">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate('/customer-ledgers')}
              className="inline-flex items-center justify-center p-2 rounded-lg text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
              aria-label={t('statementPage.back')}
              title={t('statementPage.back')}
            >
              <svg
                className="w-5 h-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
            </button>
            <div>
              <div className="flex items-center gap-2">
                <Link
                  to="/customer-ledgers"
                  className="text-xs font-medium text-neutral-500 hover:text-brand-800 dark:hover:text-brand-accent transition-colors"
                >
                  {t('statementPage.breadcrumb')}
                </Link>
                <span className="text-neutral-400 text-xs">/</span>
                <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                  {customer?.name || t('statementPage.defaultName')}
                </span>
              </div>
              <h1 className="text-xl font-bold tracking-tight text-neutral-900 dark:text-white mt-0.5">
                {t('statementPage.title')}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 no-print">
            <button
              type="button"
              onClick={handlePrintStatement}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors shadow-sm"
              title={t('statementPage.printTitle')}
            >
              <svg className="w-3.5 h-3.5 text-neutral-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
              </svg>
              <span>{t('statementPage.print')}</span>
            </button>

            <button
              type="button"
              onClick={handleExportStatement}
              disabled={loading || displayEntries.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors shadow-sm disabled:opacity-50"
              title={t('statementPage.exportTitle')}
            >
              <svg className="w-4 h-4 text-brand-700 dark:text-brand-accent" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              <span>{t('statementPage.exportCsv')}</span>
            </button>

            <button
              onClick={fetchLedger}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors shadow-sm"
              title={t('statementPage.refreshTitle')}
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
              <span>{t('statementPage.refresh')}</span>
            </button>
          </div>
        </div>

        {loadFailed && !loading && (
          <FormError message={t('customerForms.loadStatementFailed')} onRetry={fetchLedger} />
        )}

        {/* ── Customer Header Card ──────────────────────────────────── */}
        {loading && !customer ? (
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-card p-6 shadow-card animate-pulse">
            <div className="h-6 bg-neutral-200 dark:bg-neutral-800 rounded w-1/3 mb-4" />
            <div className="h-10 bg-neutral-100 dark:bg-neutral-800/60 rounded w-1/4" />
          </div>
        ) : (
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-card p-6 shadow-card">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              {/* Left: Customer Info */}
              <div className="flex items-start gap-4">
                <div className="w-14 h-14 rounded-xl bg-brand-800 dark:bg-brand-700 text-brand-accent flex items-center justify-center text-xl font-mono font-bold shrink-0 shadow-md">
                  {(customer?.name?.[0] || 'C').toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-xl font-bold text-neutral-900 dark:text-white">
                      {customer?.name}
                    </h2>
                    <Badge
                      variant={customer?.isActive !== false ? 'success' : 'neutral'}
                      label={customer?.isActive !== false ? t('statementPage.header.active') : t('statementPage.header.inactive')}
                      dot
                    />
                    {customer?.branch && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300">
                        {customer.branch}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-4 text-xs text-neutral-500 dark:text-neutral-400 mt-2 flex-wrap">
                    <span className="flex items-center gap-1">
                      <svg className="w-3.5 h-3.5 text-neutral-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                      </svg>
                      <span className="font-mono" dir="ltr">{customer?.phone || t('statementPage.header.noPhone')}</span>
                    </span>
                    {customer?.address && (
                      <span className="flex items-center gap-1">
                        <svg className="w-3.5 h-3.5 text-neutral-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                        <span>{customer.address}</span>
                      </span>
                    )}
                    <span className="text-neutral-400">
                      {t('statementPage.header.opening')} <span className="font-mono font-medium" dir="ltr">{fmtCurr(customer?.openingBalance || 0)}</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Right: Current Balance + Record Payment CTA */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5 border-t lg:border-t-0 pt-4 lg:pt-0 border-neutral-100 dark:border-neutral-800">
                <div className="text-start sm:text-end">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500 block">
                    {t('statementPage.header.currentBalance')}
                  </span>
                  <div className="mt-0.5">
                    <span
                      className={`font-mono text-3xl font-extrabold tracking-tight ${
                        currentBal > 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      <bdi dir="ltr">{fmtCurr(currentBal)}</bdi>
                    </span>
                  </div>
                  <span className="text-[11px] text-neutral-400 dark:text-neutral-500 block mt-0.5">
                    {currentBal > 0 ? t('statementPage.header.owed') : t('statementPage.header.settled')}
                  </span>
                </div>

                {canWriteOff(user?.role, currentBal) && (
                  <Button variant="secondary" onClick={() => setWriteOffOpen(true)} className="no-print">
                    {t('customers.writeOff.action')}
                  </Button>
                )}

                {canRecordPayment && (
                  <button
                    type="button"
                    onClick={handleOpenPayModal}
                    disabled={currentBal <= 0}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md text-xs font-semibold bg-brand-900 dark:bg-brand-800 text-brand-accent border border-brand-700 hover:bg-brand-950 transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed no-print"
                  >
                    <svg
                      className="w-4 h-4"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2.2}
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                    </svg>
                    <span>{t('statementPage.header.recordPayment')}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── Line Chart: Balance Over Time ─────────────────────────── */}
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-card p-5 shadow-card no-print">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100 tracking-tight">
                {t('statementPage.chart.title')}
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                {t('statementPage.chart.subtitle')}
              </p>
            </div>
            {chartData.length > 0 && (
              <span className="text-xs font-mono text-neutral-400 dark:text-neutral-500">
                {t('statementPage.chart.records', { count: entries.length })}
              </span>
            )}
          </div>

          {loading ? (
            <div className="h-64 flex items-center justify-center">
              <Spinner size="lg" className="text-brand-800 dark:text-brand-accent" />
            </div>
          ) : chartData.length === 0 ? (
            <div className="h-48 flex flex-col items-center justify-center text-neutral-400 dark:text-neutral-600">
              <svg className="w-10 h-10 mb-2 opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z" />
              </svg>
              <p className="text-xs">{t('statementPage.chart.empty')}</p>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="currentColor"
                    className="text-neutral-200 dark:text-neutral-800"
                  />
                  <XAxis
                    dataKey="formattedDate"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 11, fill: '#888888' }}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 11, fill: '#888888' }}
                    tickFormatter={(v) => `${currencySymbol} ${v}`}
                    domain={['auto', 'auto']}
                  />
                  <Tooltip content={<StatementChartTooltip />} />
                  <Line
                    type="monotone"
                    dataKey="balanceAfter"
                    stroke="#0d3b2e"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: '#7fd4a8', stroke: '#0d3b2e', strokeWidth: 1.5 }}
                    activeDot={{ r: 6, fill: '#7fd4a8', stroke: '#0d3b2e', strokeWidth: 2 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* ── Chronological DataTable ─────────────────────────────────── */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100 tracking-tight">
                {t('statementPage.list.title')}
              </h3>
              <span className="text-xs text-neutral-400 font-mono">
                ({t('statementPage.list.entries', { count: entries.length })})
              </span>
            </div>

            {/* Sort order toggle */}
            <button
              type="button"
              onClick={() => setChronologicalOrder((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors shadow-sm no-print"
            >
              <svg className="w-3.5 h-3.5 text-neutral-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
              </svg>
              <span>{chronologicalOrder ? t('statementPage.list.oldest') : t('statementPage.list.newest')}</span>
            </button>
          </div>

          <DataTable
            columns={tableColumns}
            data={displayEntries}
            loading={loading}
            emptyMessage={t('statementPage.list.empty')}
            emptySubMessage={t('statementPage.list.emptyHint')}
          />
        </div>

        <WriteOffDialog
          customer={isAdmin && writeOffOpen && customer ? { _id: customer._id ?? customerId, name: customer.name, currentBalance: currentBal } : null}
          onOpenChange={(o) => !o && setWriteOffOpen(false)}
          onDone={() => {
            setWriteOffOpen(false);
            toast.success(t('customers.writeOff.toast.done'));
            fetchLedger();
          }}
        />

        {/* ── Record Payment Modal Form ───────────────────────────────── */}
        <Modal
          isOpen={payModalOpen}
          onClose={() => setPayModalOpen(false)}
          title={t('statementPage.paymentTitle', { name: customer?.name || t('statementPage.defaultCustomer') })}
        >
          <StatementPaymentForm
            customerId={customerId}
            branchId={paymentBranchId}
            branchName={customer?.branch}
            balance={currentBal}
            currencySymbol={currencySymbol}
            customerSales={customerSales}
            loadingSales={loadingSales}
            onDone={afterPayment}
            onCancel={() => setPayModalOpen(false)}
          />
        </Modal>
      </div>
      <div className="mt-6 hidden text-center text-caption print:block">{t('print.developedBy')}</div>
    </div>
  );
}
