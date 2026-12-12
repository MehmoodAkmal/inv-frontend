import CustomSelect from '../components/ui/CustomSelect';
import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, FormError, Input as DsInput, MoneyInput, NativeSelect } from '../design-system';
import { required, useForm, validateWith } from '../forms';
import { noteRule, overpaymentMessage, paymentAmountRule } from './customers/customerFormRules';
import { useAuth } from '../context/AuthContext';
import { lowersBalance, ledgerTypeLabel, RETURN_ICON_PATH } from '../utils/ledgerTypes';
import { useCurrency } from '../utils/currency';
import {
  recordPayment,
  getCustomerLedger,
  getOutstandingBalance,
} from '../services/paymentService';
import { getCustomers } from '../services/customerService';
import { getBranches } from '../services/branchService';
import Modal from '../components/ui/Modal';
import Spinner from '../components/ui/Spinner';
import Pagination from '../components/ui/Pagination';

const fmtd = (d) =>
  new Date(d).toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' });

// ── Entry badge ───────────────────────────────────────────────────────────
function EntryBadge({ type }) {
  if (type === 'return') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-info/10 text-info ring-1 ring-info/25">
        {ledgerTypeLabel('return')}
      </span>
    );
  }
  return type === 'payment' ? (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/50">
      Payment
    </span>
  ) : (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-50 text-violet-700 ring-1 ring-violet-200/50">
      Sale
    </span>
  );
}

// ── Record Payment form (stable identity — defined outside) ───────────────
// Errors show under the field (overpayment under Amount) or in FormError above
// the buttons; only success is a toast (done by onDone).
function RecordPaymentForm({
  customers,
  branches,
  userRole,
  allowedBranchId,
  initialCustomerId,
  onDone,
  onCancel,
}) {
  const { fmtCurr } = useCurrency();
  const isAdmin = userRole === 'admin';

  const validate = (values) => {
    const selected = customers.find((c) => c._id === values.customerId);
    return validateWith({
      ...(isAdmin ? { branchId: [required()] } : {}),
      customerId: [required()],
      amount: paymentAmountRule(selected?.currentBalance, fmtCurr),
      note: noteRule,
    })(values);
  };

  const { values, field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: {
      branchId: isAdmin ? '' : (allowedBranchId ?? ''),
      customerId: initialCustomerId ?? '',
      amount: '',
      referenceSaleId: '',
      note: '',
    },
    validate,
    onSubmit: async (v, { setFieldError }) => {
      try {
        await recordPayment({
          branchId: v.branchId || allowedBranchId,
          customerId: v.customerId,
          amount: Number(v.amount),
          referenceSaleId: v.referenceSaleId || null,
          note: v.note || null,
        });
      } catch (err) {
        const over = overpaymentMessage(err, fmtCurr);
        if (over) {
          setFieldError('amount', over);
          return;
        }
        throw err;
      }
      onDone();
    },
  });

  const selected = customers.find((c) => c._id === values.customerId);

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {isAdmin ? (
        <NativeSelect
          label="Branch"
          required
          placeholder="Select branch"
          options={branches
            .filter((b) => b.isActive)
            .map((b) => ({ value: b._id, label: b.name }))}
          {...field('branchId')}
        />
      ) : (
        <DsInput
          label="Branch"
          value={branches.find((b) => b._id === allowedBranchId)?.name ?? '—'}
          disabled
          readOnly
        />
      )}

      <NativeSelect
        label="Customer"
        required
        placeholder="Select customer"
        hint={selected ? `Outstanding: ${fmtCurr(selected.currentBalance)}` : undefined}
        options={customers
          .filter((c) => c.isActive && c.currentBalance > 0)
          .map((c) => ({
            value: c._id,
            label: `${c.name}${c.phone ? ` — ${c.phone}` : ''} · owes ${fmtCurr(c.currentBalance)}`,
          }))}
        {...field('customerId')}
      />

      <MoneyInput label="Amount" required placeholder="0.00" {...field('amount')} />

      <DsInput label="Note" maxLength={500} placeholder="Optional" {...field('note')} />

      <FormError ref={formErrorRef} message={formError} />
      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={submitting}>
          Record payment
        </Button>
      </div>
    </form>
  );
}

// ── Ledger drawer ─────────────────────────────────────────────────────────
function LedgerDrawer({ customerId, customers, onClose }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [data, setData] = useState(null);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const customerInfo = customers.find((c) => c._id === customerId);

  const fetchLedger = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const params = { page, limit: 20 };
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;
      const res = await getCustomerLedger(customerId, params);
      setData(res.data.data);
      setPagination(res.data.pagination);
    } catch {
      // Shown in place of the entries, with "Try again"
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [customerId, page, startDate, endDate]);

  useEffect(() => {
    fetchLedger();
  }, [fetchLedger]);

  return createPortal(
    <div className="fixed inset-0 z-[100] flex">
      <div className="flex-1 bg-brand-900/50 backdrop-blur-sm" onClick={onClose} />
      <div className="w-full max-w-lg bg-white h-full flex flex-col shadow-card-lg dark:bg-surface-raised">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-brand-100 bg-brand-50/50 dark:border-border dark:bg-surface">
          <div>
            <h2 className="text-sm font-bold text-brand-900 dark:text-fg">
              {data?.customer?.name ?? customerInfo?.name ?? 'Customer'} — Ledger
            </h2>
            <p className="text-xs text-brand-400 mt-0.5">
              Current balance:&nbsp;
              <span
                className={`font-bold ${(data?.customer?.currentBalance ?? 0) > 0 ? 'text-amber-700' : 'text-emerald-600'}`}
              >
                {fmtCurr(data?.customer?.currentBalance ?? 0)}
              </span>
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-brand-400 hover:bg-brand-100 transition-colors dark:hover:bg-fg/5"
          >
            <svg
              className="w-4 h-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Date Filter Bar */}
        <div className="flex flex-wrap items-center gap-2 px-6 py-2.5 bg-neutral-50 dark:bg-neutral-800/60 border-b border-neutral-200 dark:border-neutral-700 text-xs">
          <span className="text-neutral-500 font-medium">Dates:</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setPage(1);
            }}
            className="input-field text-xs py-1 px-2 w-32"
          />
          <span className="text-neutral-400">–</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setPage(1);
            }}
            className="input-field text-xs py-1 px-2 w-32"
          />
          {(startDate || endDate) && (
            <button
              type="button"
              onClick={() => {
                setStartDate('');
                setEndDate('');
                setPage(1);
              }}
              className="text-xs text-rose-500 hover:underline ml-auto font-medium"
            >
              Clear
            </button>
          )}
        </div>

        {/* Entries */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex justify-center py-10">
              <Spinner size="lg" className="text-primary-500" />
            </div>
          ) : loadFailed ? (
            <div className="px-6 py-4">
              <FormError message={t('customerForms.loadLedgerFailed')} onRetry={fetchLedger} />
            </div>
          ) : !data?.entries?.length ? (
            <div className="empty-state">
              <p className="empty-state-title">No ledger entries</p>
              <p className="empty-state-desc">Transactions will appear here</p>
            </div>
          ) : (
            <div className="px-6 py-4 space-y-2">
              {data.entries.map((entry) => (
                <div
                  key={entry._id}
                  className={`flex items-start gap-3 p-3 rounded-xl border
                    ${entry.type === 'payment' ? 'bg-emerald-50/60 border-emerald-100' : entry.type === 'return' ? 'bg-info/5 border-info/20' : 'bg-brand-50/60 border-brand-100'}`}
                >
                  <div
                    className={`mt-0.5 w-7 h-7 rounded-full flex items-center justify-center shrink-0
                    ${entry.type === 'payment' ? 'bg-emerald-100' : entry.type === 'return' ? 'bg-info/10' : 'bg-violet-100'}`}
                  >
                    {entry.type === 'return' ? (
                      <svg
                        className="w-3.5 h-3.5 text-info"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2.5}
                        aria-hidden="true"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d={RETURN_ICON_PATH} />
                      </svg>
                    ) : entry.type === 'payment' ? (
                      <svg
                        className="w-3.5 h-3.5 text-emerald-600"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2.5}
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    ) : (
                      <svg
                        className="w-3.5 h-3.5 text-violet-600"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2.5}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"
                        />
                      </svg>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <EntryBadge type={entry.type} />
                      <span className="text-[10px] text-brand-400">{fmtd(entry.createdAt)}</span>
                    </div>
                    <div className="flex items-baseline justify-between mt-1">
                      <span
                        className={`text-sm font-bold ${entry.type === 'payment' ? 'text-emerald-700' : entry.type === 'return' ? 'text-info' : 'text-brand-700'}`}
                      >
                        {lowersBalance(entry.type) ? '− ' : '+ '}
                        {fmtCurr(entry.amount)}
                      </span>
                      <span className="text-xs text-brand-400">
                        Bal:{' '}
                        <span className="font-semibold text-brand-700">
                          {fmtCurr(entry.balanceAfter)}
                        </span>
                      </span>
                    </div>
                    {entry.note && (
                      <p className="text-xs text-brand-400 mt-0.5 truncate">{entry.note}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Pagination */}
        <Pagination pagination={pagination} onPageChange={setPage} />
      </div>
    </div>,
    document.body
  );
}

// ══════════════════════════════════════════════════════════════════════════
// Main Payments page
// ══════════════════════════════════════════════════════════════════════════
export default function Payments() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { fmtCurr } = useCurrency();
  const isAdmin = user?.role === 'admin';
  const canRecord = ['admin', 'manager', 'cashier'].includes(user?.role);

  const [branches, setBranches] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [outstanding, setOutstanding] = useState([]);
  const [outLoading, setOutLoading] = useState(true);
  const [outFailed, setOutFailed] = useState(false);
  const [filterBranch, setFilterBranch] = useState('');
  const [searchCustomer, setSearchCustomer] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState(null);
  const [summary, setSummary] = useState(null);

  // Record payment modal
  const [payOpen, setPayOpen] = useState(false);
  const [preselectedCustomer, setPreselectedCustomer] = useState(null);

  // Ledger drawer
  const [ledgerCustomerId, setLedgerCustomerId] = useState(null);

  // Load reference data
  useEffect(() => {
    getBranches()
      .then((r) => setBranches(r.data.data))
      .catch(() => {});
    getCustomers()
      .then((r) => setCustomers(r.data.data))
      .catch(() => {});
  }, []);

  const fetchOutstanding = useCallback(async () => {
    setOutLoading(true);
    setOutFailed(false);
    try {
      const params = { page, limit: 20 };
      if (isAdmin && filterBranch) params.branchId = filterBranch;
      if (searchCustomer.trim()) params.search = searchCustomer.trim();
      const { data } = await getOutstandingBalance(params);
      setOutstanding(data.data || []);
      setPagination(data.pagination || null);
      if (data.summary) {
        setSummary(data.summary);
      }
    } catch {
      // Shown in place of the table, with "Try again"
      setOutFailed(true);
    } finally {
      setOutLoading(false);
    }
  }, [isAdmin, filterBranch, searchCustomer, page]);

  useEffect(() => {
    fetchOutstanding();
  }, [fetchOutstanding]);

  const afterPayment = () => {
    toast.success('Payment recorded');
    setPayOpen(false);
    setPreselectedCustomer(null);
    fetchOutstanding();
    getCustomers()
      .then((r) => setCustomers(r.data.data))
      .catch(() => {});
  };

  const openPayFor = (customerId, e) => {
    e?.stopPropagation();
    setPreselectedCustomer(customerId);
    setPayOpen(true);
  };

  const totalOutstanding =
    summary?.totalOutstanding ?? outstanding.reduce((s, c) => s + (c.currentBalance || 0), 0);
  const customerCount = summary?.customerCount ?? pagination?.total ?? outstanding.length;

  return (
    <div className="space-y-6">
      {/* ── Header ──────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="page-title">Payments</h1>
          <p className="page-subtitle">Collect credit payments and view customer ledgers</p>
        </div>
        {canRecord && (
          <button
            className="btn-primary"
            onClick={() => {
              setPreselectedCustomer(null);
              setPayOpen(true);
            }}
          >
            <svg
              className="w-4 h-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            Record payment
          </button>
        )}
      </div>

      {/* ── Summary banner ────────────────────────────────────────────── */}
      {!outLoading && !outFailed && (outstanding.length > 0 || customerCount > 0) && (
        <div className="card p-4 flex flex-wrap items-center gap-6">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-amber-50">
              <svg
                className="w-5 h-5 text-amber-600"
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
            </div>
            <div>
              <p className="text-[10px] font-bold text-brand-500 uppercase tracking-wider">
                Total Outstanding
              </p>
              <p className="text-2xl font-extrabold text-amber-700 tracking-tight">
                {fmtCurr(totalOutstanding)}
              </p>
            </div>
          </div>
          <div className="h-10 w-px bg-brand-100 hidden sm:block dark:bg-fg/10" />
          <div>
            <p className="text-[10px] font-bold text-brand-500 uppercase tracking-wider">
              Customers with Balance
            </p>
            <p className="text-2xl font-extrabold text-brand-900 tracking-tight dark:text-fg">
              {customerCount}
            </p>
          </div>
        </div>
      )}

      {/* ── Filters Bar ─────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-end gap-3">
        {/* Search by Customer Name / Phone */}
        <div className="w-64">
          <label className="label text-xs">Search Customer</label>
          <div className="relative">
            <input
              type="text"
              placeholder="Search by customer or phone…"
              value={searchCustomer}
              onChange={(e) => {
                setSearchCustomer(e.target.value);
                setPage(1);
              }}
              className="input-field w-full text-sm py-2 pl-9"
            />
            <svg
              className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>
        </div>

        {isAdmin && (
          <div>
            <label className="label text-xs">Branch</label>
            <CustomSelect
              value={filterBranch}
              onChange={(e) => {
                setFilterBranch(e.target.value);
                setPage(1);
              }}
              className="input-field w-auto text-sm py-2"
            >
              <option value="">All branches</option>
              {branches.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name}
                </option>
              ))}
            </CustomSelect>
          </div>
        )}
      </div>

      {/* ── Outstanding table ─────────────────────────────────────────── */}
      <div className="card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-brand-100 bg-brand-50/50 dark:border-border dark:bg-surface">
          <h3 className="text-xs font-bold text-brand-700 uppercase tracking-wider">
            Outstanding Balances
          </h3>
        </div>

        {outLoading ? (
          <div className="flex justify-center py-10">
            <Spinner size="lg" className="text-primary-500" />
          </div>
        ) : outFailed ? (
          <div className="p-5">
            <FormError message={t('customerForms.loadOutstandingFailed')} onRetry={fetchOutstanding} />
          </div>
        ) : outstanding.length === 0 ? (
          <div className="empty-state">
            <svg className="empty-state-icon" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            <p className="empty-state-title">
              {searchCustomer ? 'No matching balances' : 'All settled'}
            </p>
            <p className="empty-state-desc">
              {searchCustomer
                ? `No customers match "${searchCustomer}".`
                : 'No outstanding credit balances'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-brand-100 dark:divide-border">
              <thead>
                <tr>
                  {['Customer', 'Phone', 'Balance', '% of Total', 'Actions'].map((h) => (
                    <th key={h} className="table-th">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-brand-50 dark:bg-surface-raised dark:divide-border">
                {outstanding.map((c) => {
                  const pct =
                    totalOutstanding > 0 ? (c.currentBalance / totalOutstanding) * 100 : 0;
                  return (
                    <tr key={c._id} className="table-row">
                      <td className="table-td">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-primary-600 flex items-center justify-center text-xs font-bold text-white shrink-0">
                            {c.name[0].toUpperCase()}
                          </div>
                          <span className="font-semibold text-brand-900 text-sm dark:text-fg">{c.name}</span>
                        </div>
                      </td>
                      <td className="table-td">{c.phone || '—'}</td>
                      <td className="table-td">
                        <span className="text-amber-700 font-bold text-sm">
                          {fmtCurr(c.currentBalance)}
                        </span>
                      </td>
                      <td className="table-td">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 bg-brand-100 rounded-full overflow-hidden w-20 dark:bg-fg/10">
                            <div
                              className="h-full bg-amber-400 rounded-full"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-xs text-brand-400">{pct.toFixed(0)}%</span>
                        </div>
                      </td>
                      <td className="table-td">
                        <div className="flex items-center gap-1.5">
                          <button
                            className="btn-secondary py-1 px-2.5 text-xs"
                            onClick={() => setLedgerCustomerId(c._id)}
                          >
                            Ledger
                          </button>
                          {canRecord && (
                            <button
                              className="btn-primary py-1 px-2.5 text-xs"
                              onClick={(e) => openPayFor(c._id, e)}
                            >
                              Pay
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination pagination={pagination} onPageChange={setPage} />
      </div>

      {/* ── Record Payment modal ─────────────────────────────────────── */}
      <Modal
        isOpen={payOpen}
        onClose={() => {
          setPayOpen(false);
          setPreselectedCustomer(null);
        }}
        title="Record payment"
      >
        <RecordPaymentForm
          customers={customers}
          branches={branches}
          userRole={user?.role}
          allowedBranchId={user?.branchId}
          initialCustomerId={preselectedCustomer}
          onDone={afterPayment}
          onCancel={() => {
            setPayOpen(false);
            setPreselectedCustomer(null);
          }}
        />
      </Modal>

      {/* ── Ledger drawer ────────────────────────────────────────────── */}
      {ledgerCustomerId && (
        <LedgerDrawer
          customerId={ledgerCustomerId}
          customers={[...customers, ...outstanding]}
          onClose={() => setLedgerCustomerId(null)}
        />
      )}
    </div>
  );
}
