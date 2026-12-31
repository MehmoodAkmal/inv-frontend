import { useState, useEffect, useMemo, useCallback, useContext, useRef } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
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
import { refreshHome } from '../utils/refreshHome';
import { recordPayment } from '../services/paymentService';
import { buildStatement, loadStatement } from './customers/statement';
import { periodText, signOf, statementCsv, statementPaper, totalLabel } from './customers/statementPaper';
import { PERIOD_KINDS, periodDates } from './customers/statementPeriod';
import { DateRangeFilter } from './filters/FilterParts';
import { rangeIsValid } from './filters/filterRules';
import BalanceMessageDialog from './slips/BalanceMessageDialog';
import SlipDialog from './slips/Slip';
import { canSendBalance, paymentSlip, slipFromEntry, undoSlip } from './slips/slip';
import UndoPaymentDialog from './undo/UndoPaymentDialog';
import UndoneMark from './undo/UndoneMark';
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
  DialogFooter,
  FormError,
  Input as DsInput,
  MoneyInput,
  NativeSelect,
  RadioGroup,
} from '../design-system';
import { ALREADY_SAVED, AlreadySaved, StillNeeded, useForm, useSaveOnce } from '../forms';
import {
  assertOk,
  noteRule,
  overpaymentMessage,
  paymentAmountRule,
} from './customers/customerFormRules';
import { entryTone, lowersBalance, ledgerTypeLabel } from '../utils/ledgerTypes';
import WriteOffDialog from './customers/WriteOffDialog';
import { canWriteOff } from './customers/writeOffRules';
import { useCurrency, getCurrencySymbol } from '../utils/currency';
import { exportToCsv } from '../utils/exportCsv';
import { printLedger } from '../utils/printLedger';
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
    <div className="bg-surface-raised border border-border rounded-lg p-3 shadow-xl text-xs space-y-1 z-50">
      <div className="flex items-center justify-between gap-4 border-b border-border pb-1">
        <span className="font-semibold text-fg">{data.formattedDate}</span>
        <span
          className={`inline-flex px-1.5 py-0.2 rounded text-[10px] font-bold ${
            data.kind === 'payment'
              ? 'bg-success/10 text-success'
              : data.kind === 'return'
                ? 'bg-info/10 text-info'
              : data.kind === 'writeoff'
                ? 'bg-warning/10 text-warning'
              : data.kind === 'writeoff_reversal' || data.kind === 'payment_reversal'
                ? 'bg-danger/10 text-danger'
              : data.kind === 'sale'
                ? 'bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300'
                : 'bg-fg/5 text-muted'
          }`}
        >
          {data.type}
        </span>
      </div>
      {data.amount !== undefined && (
        <div className="flex items-center justify-between gap-4 text-muted">
          <span>{t('statementPage.chart.tooltipAmount')}</span>
          <span className="money font-medium text-fg" dir="ltr">
            {getCurrencySymbol()} {fmt(data.amount)}
          </span>
        </div>
      )}
      <div className="flex items-center justify-between gap-4 text-muted">
        <span>{t('statementPage.chart.tooltipBalance')}</span>
        <span className="money font-bold text-primary" dir="ltr">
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
  onRefresh,
  onCancel,
}) {
  const { formatCurrency: fmtCurr } = useCurrency();
  const { t } = useTranslation();
  const once = useSaveOnce({ refresh: onRefresh }); // one key as long as the form is open
  const { field, handleSubmit, formError, formErrorRef, missingOf, submitting } = useForm({
    initialValues: { amount: '', referenceSaleId: '', note: '', moneyAccountId: '' },
    validate: { amount: paymentAmountRule(balance, fmtCurr), note: noteRule },
    onSubmit: async (values, { setFieldError, setFormError }) => {
      if (!branchId) {
        setFormError('customerForms.noBranch');
        return;
      }
      let res;
      try {
        const body = {
          customerId,
          branchId,
          amount: Number(values.amount),
          note: values.note.trim() || null,
          referenceSaleId: values.referenceSaleId || null,
          ...accountField('moneyAccountId', values.moneyAccountId),
        };
        res = await once.send(async (key) => assertOk(await recordPayment(body, key)));
      } catch (err) {
        const over = overpaymentMessage(err, fmtCurr);
        if (over) {
          setFieldError('amount', over);
          return;
        }
        throw err;
      }
      if (res === ALREADY_SAVED) return;
      onDone(res?.data?.data); // data: { entry, currentBalance, customerBalanceAt }
    },
  });

  const missing = missingOf({ amount: t('statementPage.form.amount', { symbol: currencySymbol }) });
  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {/* Balance Overview in Modal */}
      <div className="p-3 bg-surface border border-border rounded-lg flex items-center justify-between">
        <div>
          <span className="text-[10px] font-bold text-muted">
            {t('statementPage.form.outstanding')}
          </span>
          <p className="money text-lg font-bold text-danger">
            <bdi dir="ltr">{fmtCurr(balance)}</bdi>
          </p>
        </div>
        <div className="text-end">
          <span className="text-[10px] font-bold text-muted">
            {t('statementPage.form.branch')}
          </span>
          <p className="text-xs font-semibold text-fg">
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
        <div className="flex items-center gap-2 text-xs text-muted py-1">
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

      <AlreadySaved once={once} onFinish={onCancel} onAnother={handleSubmit} />
      <FormError ref={formErrorRef} message={formError} />
      <DialogFooter>
        <StillNeeded names={missing} />
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          {t('statementPage.form.cancel')}
        </Button>
        <Button type="submit" loading={submitting} disabled={missing.length > 0 || Boolean(once.saved)}>
          {t('statementPage.form.record')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Keyed by customer: another customer starts empty, never with the last one's entries. */
export default function CustomerStatement() {
  const { id } = useParams();
  return <Statement key={id} customerId={id} />;
}

function Statement({ customerId }) {
  const { t, i18n } = useTranslation();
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
  const [period, setPeriod] = useState(null); // of the entries shown; null = everything
  const [readAt, setReadAt] = useState(null); // when this statement was asked for
  const [loadedDays, setLoadedDays] = useState(null); // the days the entries shown were asked for

  // Which days: everything (as always), a month, or chosen dates
  const [kind, setKind] = useState('all');
  const [range, setRange] = useState(() => periodDates('thisMonth'));
  const { startDate = '', endDate = '' } = periodDates(kind, range) ?? {};
  const daysKey = `${startDate}|${endDate}`;
  const daysOk = kind === 'all' || Boolean(startDate && endDate && rangeIsValid(startDate, endDate));

  // Slip of a payment or return, and the balance message
  const [slip, setSlip] = useState(null);
  const [messageOpen, setMessageOpen] = useState(false);
  const [undoing, setUndoing] = useState(null); // the payment being undone (owner only)

  // Sort toggle for ledger entries (true = oldest first / chronological; false = newest first)
  const [chronologicalOrder, setChronologicalOrder] = useState(true);

  // Write off the balance (owner only)
  const [writeOffOpen, setWriteOffOpen] = useState(false);

  // Modal State for Recording Payment
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [customerSales, setCustomerSales] = useState([]);
  const [loadingSales, setLoadingSales] = useState(false);

  // Only the newest load may fill the page (Refresh pressed again)
  const loadRef = useRef(0);

  // Load the whole ledger: every page, or nothing
  const fetchLedger = useCallback(async () => {
    if (!customerId || !daysOk) return;
    loadRef.current += 1;
    const mine = loadRef.current;
    const isCurrent = () => loadRef.current === mine;
    setLoading(true);
    setLoadFailed(false);
    const askedAt = new Date();
    try {
      const statement = await loadStatement(customerId, isCurrent, startDate ? { startDate, endDate } : null);
      if (!statement) return;
      setCustomer(statement.customer);
      setEntries(statement.entries);
      setPeriod(statement.period);
      setReadAt(askedAt);
      setLoadedDays(daysKey);
    } catch {
      // Shown at the top of the page, with "Try again"
      if (isCurrent()) setLoadFailed(true);
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [customerId, daysOk, startDate, endDate, daysKey]);

  useEffect(() => {
    fetchLedger();
    return () => {
      loadRef.current += 1; // page left: stop asking for more pages
    };
  }, [fetchLedger]);

  // Oldest first, with running balances worked out from the opening balance
  const statement = useMemo(() => buildStatement(customer, entries, period), [customer, entries, period]);
  const { rows, opening, closing, totals, matches, shouldBe } = statement;
  // Never the entries of one period under the name of another
  const ready = !loading && !loadFailed && Boolean(customer) && loadedDays === daysKey;
  // A statement that does not add up must not be given to the customer
  const mismatch = ready && !matches;
  const canPrint = ready && matches;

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

  const qc = useContext(QueryClientContext);
  const refreshAfterPayment = () => {
    fetchLedger();
    refreshHome(qc);
  };
  const afterPayment = (data) => {
    toast.success(t('statementPage.paymentRecorded'));
    noticeIfSavedLate(savedEntry(data));
    setSlip(paymentSlip(data, { customer, user }));
    setPayModalOpen(false);
    refreshAfterPayment();
  };

  const afterUndo = (data) => {
    setUndoing(null);
    setSlip(data ? undoSlip(data, { customer, user }) : null);
  };

  // Chart data: Chronological points with date and balanceAfter
  const chartData = useMemo(() => {
    const openedAt = period?.startDate ?? customer?.createdAt;
    if (!rows.length) {
      if (customer) {
        return [
          {
            index: 0,
            date: openedAt,
            formattedDate: fmtdShort(openedAt),
            type: t('statementPage.opening'),
            amount: 0,
            balanceAfter: opening,
          },
        ];
      }
      return [];
    }

    const points = [];

    // Add opening balance start point if exists
    if (opening > 0) {
      points.push({
        index: 0,
        date: openedAt || rows[0]?.createdAt,
        formattedDate: fmtdShort(openedAt || rows[0]?.createdAt),
        type: t('statementPage.opening'),
        amount: opening,
        balanceAfter: opening,
      });
    }

    rows.forEach((entry) => {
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
  }, [rows, customer, opening, period, t]);

  // Rows for the table: the opening balance, the entries, the closing balance.
  // Newest first is the exact reverse, so balances still follow.
  const displayEntries = useMemo(() => {
    if (!rows.length && !opening && !period) return [];
    const all = [
      { _id: 'opening', line: 'opening', createdAt: period?.startDate, balanceAfter: opening },
      ...rows,
      { _id: 'closing', line: 'closing', createdAt: period?.endDate, balanceAfter: closing },
    ];
    return chronologicalOrder ? all : all.reverse();
  }, [rows, opening, closing, period, chronologicalOrder]);

  const about = { statement, customer, period, readAt, business: businessName, t, fmtCurr, lang: i18n.language };
  const handleExportStatement = () => {
    const { name, ...table } = statementCsv(about);
    exportToCsv(name, table);
    toast.success(t('statementPage.exported'));
  };

  // Columns for chronological DataTable
  const tableColumns = [
    {
      key: 'createdAt',
      label: t('statementPage.cols.date'),
      render: (val, row) => (
        <span className="text-xs text-fg">
          {row.line ? fmtdShort(val) : fmtd(val)}
        </span>
      ),
    },
    {
      key: 'type',
      label: t('statementPage.cols.type'),
      align: 'center',
      render: (val, row) => {
        if (row.line) return <span className="font-bold">{t(`statementPage.period.${row.line}`)}</span>;
        return (
          <span className="inline-flex items-center gap-1">
            <Badge variant={entryTone(val).badge} label={ledgerTypeLabel(val)} dot />
            {row.undone && <Badge variant="neutral" label={t('undo.mark.undone')} />}
          </span>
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
              className="inline-flex items-center gap-1 money text-xs text-primary font-semibold"
              title={t('statementPage.saleRef', { id: saleId })}
            >
              #INV-{shortId}
            </span>
          );
        }
        if (row.type === 'payment') {
          return (
            <span className="text-xs text-muted italic">
              {t('statementPage.direct')}
            </span>
          );
        }
        return row.line ? null : <span className="text-xs text-muted">—</span>;
      },
    },
    {
      key: 'amount',
      label: t('statementPage.cols.amount'),
      type: 'currency',
      align: 'right',
      render: (val, row) => {
        if (row.line) return null;
        const isPayment = lowersBalance(row.type);
        const tone =
          row.type === 'writeoff'
            ? 'text-warning'
            : row.type === 'writeoff_reversal' || row.type === 'payment_reversal'
              ? 'text-danger'
              : isPayment
                ? 'text-success'
                : 'text-fg';
        return (
          <span className={`money text-sm font-bold ${tone}`} dir="ltr">
            {signOf(row.type)}{fmtCurr(val)}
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
            className={`money text-sm font-bold ${
              bal > 0
                ? 'text-warning'
                : 'text-success'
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
          {row.line ? null : val ? (
            <span className="text-fg block truncate" title={val}>
              {val}
            </span>
          ) : (
            <span className="text-muted">—</span>
          )}
          {row.createdBy && (
            <span className="text-[10px] text-muted block">
              {t('statementPage.by', { name: `${row.createdBy.firstName} ${row.createdBy.lastName}` })}
            </span>
          )}
          <UndoneMark undone={row.undone} />
        </div>
      ),
    },
    {
      key: 'slip',
      label: '',
      headerClassName: 'no-print',
      className: 'no-print',
      render: (_, row) => (
        <div className="flex gap-2">
          {canPrint && ['payment', 'payment_reversal', 'return'].includes(row.type) && (
            <Button
              variant="secondary"
              aria-label={t('slips.openFor', { amount: fmtCurr(row.amount), date: fmtd(row.createdAt) })}
              onClick={() => setSlip(slipFromEntry(row, { customer, readAt }))}
            >
              {t('slips.open')}
            </Button>
          )}
          {isAdmin && ready && row.type === 'payment' && !row.undone && (
            <Button
              variant="secondary"
              className="text-danger"
              aria-label={t('undo.payment.openFor', { amount: fmtCurr(row.amount), date: fmtd(row.createdAt) })}
              onClick={() => setUndoing(row)}
            >
              {t('undo.action')}
            </Button>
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
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-border">
          <div className="flex items-center gap-3">
            <Button variant="secondary" size="icon"
              onClick={() => navigate('/customer-ledgers')}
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
            </Button>
            <div>
              <div className="flex items-center gap-2">
                <Link
                  to="/customer-ledgers"
                  className="text-xs font-medium text-muted hover:text-primary transition-colors"
                >
                  {t('statementPage.breadcrumb')}
                </Link>
                <span className="text-muted text-xs">/</span>
                <span className="text-xs font-semibold text-fg">
                  {customer?.name || t('statementPage.defaultName')}
                </span>
              </div>
              <h1 className="text-xl font-bold tracking-tight text-fg mt-0.5">
                {t('statementPage.title')}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            <Button variant="secondary"
              type="button"
              onClick={() => printLedger(statementPaper(about))}
              disabled={!canPrint}
              title={t('statementPage.printTitle')}
            >
              <svg className="w-3.5 h-3.5 text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
              </svg>
              <span>{t('statementPage.print')}</span>
            </Button>

            <Button variant="secondary"
              type="button"
              onClick={handleExportStatement}
              disabled={!canPrint || displayEntries.length === 0}
              title={t('statementPage.exportTitle')}
            >
              <svg className="w-4 h-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              <span>{t('statementPage.exportCsv')}</span>
            </Button>

            <Button variant="secondary"
              onClick={fetchLedger}
              disabled={loading || !daysOk}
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
            </Button>
          </div>
        </div>

        {/* ── Which days ───────────────────────────────────────────── */}
        <div className="flex flex-wrap items-start gap-x-4 gap-y-2 no-print">
          <RadioGroup
            variant="pills"
            label={t('statementPage.period.label')}
            value={kind}
            onChange={setKind}
            options={PERIOD_KINDS.map((k) => ({ value: k, label: t(`statementPage.period.${k}`) }))}
          />
          {kind === 'range' && (
            <DateRangeFilter
              from={range.startDate}
              to={range.endDate}
              onFromChange={(v) => setRange((r) => ({ ...r, startDate: v }))}
              onToChange={(v) => setRange((r) => ({ ...r, endDate: v }))}
            />
          )}
        </div>
        {!(startDate && endDate) && kind === 'range' && (
          <p className="text-body-sm text-muted">{t('statementPage.period.chooseBoth')}</p>
        )}

        {loadFailed && !loading && (
          <FormError message={t('customerForms.loadStatementFailed')} onRetry={fetchLedger} />
        )}
        {mismatch && (
          <FormError
            message={t('statementPage.mismatch', { entries: fmtCurr(closing), balance: fmtCurr(shouldBe) })}
            onRetry={fetchLedger}
          />
        )}

        {/* Nothing below when the first load failed: empty boxes would read as "nothing owed".
            Not printable (Ctrl+P too) unless the statement is complete and adds up. */}
        {daysOk && (loading || customer) && (
          <div className={canPrint ? 'space-y-6' : 'space-y-6 print:hidden'}>
            {/* ── Customer Header Card ──────────────────────────────────── */}
            {loading && !customer ? (
              <div className="bg-surface-raised border border-border rounded-card p-6 shadow-card animate-pulse">
                <div className="h-6 bg-fg/10 rounded w-1/3 mb-4" />
                <div className="h-10 bg-fg/5 rounded w-1/4" />
              </div>
            ) : (
              <div className="bg-surface-raised border border-border rounded-card p-6 shadow-card">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                  {/* Left: Customer Info */}
                  <div className="flex items-start gap-4">
                    <div className="w-14 h-14 rounded-xl bg-primary text-primary-foreground flex items-center justify-center text-xl money font-bold shrink-0 shadow-md">
                      {(customer?.name?.[0] || 'C').toUpperCase()}
                    </div>
                    <div>
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <h2 className="text-xl font-bold text-fg">
                          {customer?.name}
                        </h2>
                        <Badge
                          variant={customer?.isActive !== false ? 'success' : 'neutral'}
                          label={customer?.isActive !== false ? t('statementPage.header.active') : t('customers.switchedOff')}
                          dot
                          // The paper goes to the customer
                          className={customer?.isActive === false ? 'no-print' : ''}
                        />
                        {customer?.branch && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-fg/5 text-fg">
                            {customer.branch}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-4 text-xs text-muted mt-2 flex-wrap">
                        <span className="flex items-center gap-1">
                          <svg className="w-3.5 h-3.5 text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                          </svg>
                          <span className="money" dir="ltr">{customer?.phone || t('statementPage.header.noPhone')}</span>
                        </span>
                        {customer?.address && (
                          <span className="flex items-center gap-1">
                            <svg className="w-3.5 h-3.5 text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                            </svg>
                            <span>{customer.address}</span>
                          </span>
                        )}
                        <span className="text-muted">
                          {t('statementPage.header.opening')} <span className="money font-medium" dir="ltr">{fmtCurr(customer?.openingBalance || 0)}</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right: Current Balance + Record Payment CTA */}
                  <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5 border-t lg:border-t-0 pt-4 lg:pt-0 border-border">
                    <div className="text-start sm:text-end">
                      <span className="text-[11px] font-semibold text-muted block">
                        {t('statementPage.header.currentBalance')}
                      </span>
                      <div className="mt-0.5">
                        <span
                          className={`money text-3xl font-extrabold tracking-tight ${
                            currentBal > 0
                              ? 'text-danger'
                              : 'text-success'
                          }`}
                        >
                          <bdi dir="ltr">{fmtCurr(currentBal)}</bdi>
                        </span>
                      </div>
                      <span className="text-[11px] text-muted block mt-0.5">
                        {currentBal > 0 ? t('statementPage.header.owed') : t('statementPage.header.settled')}
                      </span>
                    </div>

                    {canPrint && canSendBalance(currentBal) && (
                      <Button variant="secondary" onClick={() => setMessageOpen(true)} className="no-print">
                        {t('slips.balance.action')}
                      </Button>
                    )}

                    {canWriteOff(user?.role, currentBal) && (
                      <Button variant="secondary" onClick={() => setWriteOffOpen(true)} className="no-print">
                        {t('customers.writeOff.action')}
                      </Button>
                    )}

                    {canRecordPayment && (
                      <Button variant="primary" className="no-print"
                        type="button"
                        onClick={handleOpenPayModal}
                        disabled={currentBal <= 0}
                      >
                        <span>{t('statementPage.header.recordPayment')}</span>
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ── The period and its totals ─────────────────────────────── */}
            {ready && (
              <section className="rounded-card border border-border bg-surface-raised p-4 shadow-card" data-testid="statement-period">
                <h3 className="text-body-sm font-bold text-fg">{periodText(period, readAt, t)}</h3>
                <dl className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-5">
                  {[
                    [t('statementPage.period.opening'), fmtCurr(opening)],
                    ...totals.map(({ type, amount }) => [totalLabel(type, t), `${signOf(type)}${fmtCurr(amount)}`]),
                    [t('statementPage.period.closing'), fmtCurr(closing)],
                  ].map(([label, value]) => (
                    <div key={label} className="min-w-0">
                      <dt className="text-caption text-muted">{label}</dt>
                      <dd className="money text-body font-bold text-fg"><bdi dir="ltr">{value}</bdi></dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

            {/* ── Line Chart: Balance Over Time ─────────────────────────── */}
            <div className="bg-surface-raised border border-border rounded-card p-5 shadow-card no-print">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-bold text-fg tracking-tight">
                    {t('statementPage.chart.title')}
                  </h3>
                  <p className="text-xs text-muted mt-0.5">
                    {t('statementPage.chart.subtitle')}
                  </p>
                </div>
                {chartData.length > 0 && (
                  <span className="text-xs money text-muted">
                    {t('statementPage.chart.records', { count: entries.length })}
                  </span>
                )}
              </div>

              {loading ? (
                <div className="h-64 flex items-center justify-center">
                  <Spinner size="lg" className="text-primary" />
                </div>
              ) : chartData.length === 0 ? (
                <div className="h-48 flex flex-col items-center justify-center text-muted">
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
                        className="text-fg"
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
                        stroke="rgb(var(--primary))"
                        strokeWidth={2.5}
                        dot={{ r: 3.5, fill: 'rgb(var(--surface-raised))', stroke: 'rgb(var(--primary))', strokeWidth: 1.5 }}
                        activeDot={{ r: 6, fill: 'rgb(var(--surface-raised))', stroke: 'rgb(var(--primary))', strokeWidth: 2 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* ── Chronological DataTable ─────────────────────────────────── */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-fg tracking-tight">
                    {t('statementPage.list.title')}
                  </h3>
                  <span className="text-xs text-muted money">
                    ({t('statementPage.list.entries', { count: entries.length })})
                  </span>
                </div>

                {/* Sort order toggle */}
                <Button variant="secondary" className="no-print"
                  type="button"
                  onClick={() => setChronologicalOrder((prev) => !prev)}
                >
                  <svg className="w-3.5 h-3.5 text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
                  </svg>
                  <span>{chronologicalOrder ? t('statementPage.list.oldest') : t('statementPage.list.newest')}</span>
                </Button>
              </div>

              <DataTable
                columns={tableColumns}
                data={displayEntries}
                loading={loading}
                emptyMessage={t('statementPage.list.empty')}
                emptySubMessage={t('statementPage.list.emptyHint')}
                rowClassName={(row) => (row.line ? 'bg-surface' : '')}
              />
            </div>
          </div>
        )}

        <SlipDialog slip={slip} onClose={() => setSlip(null)} />
        <UndoPaymentDialog
          payment={undoing}
          customerName={customer?.name ?? ''}
          onDone={afterUndo}
          onRefresh={fetchLedger}
          onClose={() => setUndoing(null)}
        />
        <BalanceMessageDialog
          customer={messageOpen ? { name: customer.name, phone: customer.phone, balance: currentBal, branchName: customer.branch, readAt } : null}
          onClose={() => setMessageOpen(false)}
        />

        <WriteOffDialog
          customer={isAdmin && writeOffOpen && customer ? { _id: customer._id ?? customerId, name: customer.name, currentBalance: currentBal } : null}
          onOpenChange={(o) => !o && setWriteOffOpen(false)}
          onDone={() => {
            setWriteOffOpen(false);
            toast.success(t('customers.writeOff.toast.done'));
            fetchLedger();
          }}
          onRefresh={fetchLedger}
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
            onRefresh={refreshAfterPayment}
            onCancel={() => setPayModalOpen(false)}
          />
        </Modal>
      </div>
      <div className="mt-6 hidden text-center text-caption print:block">{t('print.developedBy')}</div>
    </div>
  );
}
