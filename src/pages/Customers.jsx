import CustomSelect from '../components/ui/CustomSelect';
import Input from '../components/ui/Input';
import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import {
  Button,
  FormError,
  Input as DsInput,
  MoneyInput,
} from '../design-system';
import { useForm } from '../forms';
import { CustomerCreateForm, CustomerEditForm } from './customers/CustomerForms';
import {
  noteRule,
  overpaymentMessage,
  paymentAmountRule,
} from './customers/customerFormRules';
import { useAuth } from '../context/AuthContext';
import { lowersBalance, ledgerTypeLabel, RETURN_ICON_PATH } from '../utils/ledgerTypes';
import { useCurrency } from '../utils/currency';
import {
  getCustomers,
  createCustomer,
  updateCustomer,
  deactivateCustomer,
} from '../services/customerService';
import { getBranches } from '../services/branchService';
import { recordPayment, getCustomerLedger } from '../services/paymentService';
import Modal from '../components/ui/Modal';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Spinner from '../components/ui/Spinner';
import Pagination from '../components/ui/Pagination';

// ── Helpers ───────────────────────────────────────────────────────────────
const fmtd = (d) =>
  new Date(d).toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' });

// ── Skeleton row ──────────────────────────────────────────────────────────
function SkeletonRow() {
  return (
    <tr>
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <td key={i} className="px-4 py-3.5">
          <div className="skeleton h-3 rounded w-24" />
        </td>
      ))}
    </tr>
  );
}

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

// ══════════════════════════════════════════════════════════════════════════
// Quick payment (inside the drawer): amount up to the balance, optional note
// ══════════════════════════════════════════════════════════════════════════
function QuickPaymentForm({ customerId, branchId, balance, onDone, onCancel }) {
  const { fmtCurr } = useCurrency();
  const { field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: { amount: '', note: '' },
    validate: { amount: paymentAmountRule(balance, fmtCurr), note: noteRule },
    onSubmit: async (values, { setFieldError }) => {
      try {
        await recordPayment({
          customerId,
          amount: Number(values.amount),
          branchId,
          note: values.note || null,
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

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="px-6 py-4 bg-white border-b border-brand-100 space-y-3 dark:bg-surface-raised dark:border-border"
    >
      <p className="text-xs font-bold text-brand-700 uppercase tracking-wider">Quick Payment</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <MoneyInput label="Amount" required autoFocus placeholder="0.00" {...field('amount')} />
        <DsInput label="Note" maxLength={500} placeholder="Optional" {...field('note')} />
      </div>
      <FormError ref={formErrorRef} message={formError} />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" size="sm" onClick={onCancel} disabled={submitting}>
          Cancel
        </Button>
        <Button type="submit" size="sm" loading={submitting}>
          Record
        </Button>
      </div>
    </form>
  );
}

// ══════════════════════════════════════════════════════════════════════════
// Customer Detail Drawer — full ledger + quick payment
// ══════════════════════════════════════════════════════════════════════════
function CustomerDetailDrawer({
  customer,
  branches,
  userRole,
  allowedBranchId,
  onClose,
  onCustomerUpdated,
}) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const [ledgerLoading, setLedgerLoading] = useState(true);
  const [ledgerData, setLedgerData] = useState(null);
  const [ledgerPag, setLedgerPag] = useState(null);
  const [page, setPage] = useState(1);

  const [ledgerFailed, setLedgerFailed] = useState(false);
  const [showPay, setShowPay] = useState(false);

  const fetchLedger = useCallback(async () => {
    setLedgerLoading(true);
    setLedgerFailed(false);
    try {
      const res = await getCustomerLedger(customer._id, { page, limit: 15 });
      setLedgerData(res.data.data);
      setLedgerPag(res.data.pagination);
    } catch {
      // Shown in place of the ledger, with "Try again"
      setLedgerFailed(true);
    } finally {
      setLedgerLoading(false);
    }
  }, [customer._id, page]);

  useEffect(() => {
    fetchLedger();
  }, [fetchLedger]);

  const branchId =
    userRole === 'admin' ? (customer.branchId?._id ?? customer.branchId) : allowedBranchId;

  const afterPayment = () => {
    toast.success('Payment recorded');
    setShowPay(false);
    setPage(1);
    fetchLedger();
    onCustomerUpdated(); // refresh parent list
  };

  const balance = ledgerData?.customer?.currentBalance ?? customer.currentBalance;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex">
      {/* Backdrop */}
      <div className="flex-1 bg-brand-900/50 backdrop-blur-sm" onClick={onClose} />

      {/* Drawer */}
      <div className="w-full max-w-lg bg-white h-full flex flex-col shadow-card-lg overflow-hidden dark:bg-surface-raised">
        {/* ── Header ──────────────────────────────────────────────── */}
        <div className="flex items-start justify-between px-6 py-5 border-b border-brand-100 bg-brand-50/50 dark:border-border dark:bg-surface">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-primary-600 flex items-center justify-center text-lg font-bold text-white shrink-0">
              {customer.name[0].toUpperCase()}
            </div>
            <div>
              <h2 className="text-base font-bold text-brand-900 dark:text-fg">{customer.name}</h2>
              <p className="text-xs text-brand-500 mt-0.5">{customer.phone || 'No phone'}</p>
              {customer.address && <p className="text-xs text-brand-400">{customer.address}</p>}
            </div>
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

        {/* ── Balance banner ───────────────────────────────────────── */}
        <div
          className={`px-6 py-4 flex items-center justify-between ${balance > 0 ? 'bg-amber-50 border-b border-amber-100' : 'bg-emerald-50 border-b border-emerald-100'}`}
        >
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-brand-500">
              Current Balance
            </p>
            <p
              className={`text-3xl font-extrabold tracking-tight mt-0.5 ${balance > 0 ? 'text-amber-700' : 'text-emerald-700'}`}
            >
              {fmtCurr(balance)}
            </p>
            <p className="text-xs text-brand-400 mt-0.5">Opening: {fmtCurr(customer.openingBalance)}</p>
          </div>
          <div className="flex flex-col gap-2 items-end">
            {balance > 0 && (
              <button
                onClick={() => setShowPay(!showPay)}
                className="btn-primary py-2 px-4 text-sm"
              >
                {showPay ? 'Cancel' : 'Record Payment'}
              </button>
            )}
            <span
              className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold ${customer.isActive ? 'badge-active' : 'badge-inactive'}`}
            >
              {customer.isActive ? 'Active' : 'Inactive'}
            </span>
          </div>
        </div>

        {/* ── Quick payment form ────────────────────────────────────── */}
        {showPay && (
          <QuickPaymentForm
            customerId={customer._id}
            branchId={branchId}
            balance={balance}
            onDone={afterPayment}
            onCancel={() => setShowPay(false)}
          />
        )}

        {/* ── Ledger timeline ───────────────────────────────────────── */}
        <div className="flex-1 overflow-y-auto">
          <div className="px-6 py-3 flex items-center justify-between sticky top-0 bg-white border-b border-brand-100 z-10 dark:bg-surface-raised dark:border-border">
            <h3 className="text-xs font-bold text-brand-700 uppercase tracking-wider">
              Ledger History
              {ledgerPag && (
                <span className="ml-2 font-normal text-brand-400">({ledgerPag.total} entries)</span>
              )}
            </h3>
          </div>

          {ledgerLoading ? (
            <div className="flex justify-center py-10">
              <Spinner size="lg" className="text-primary-500" />
            </div>
          ) : ledgerFailed ? (
            <div className="px-6 py-4">
              <FormError message={t('customerForms.loadLedgerFailed')} onRetry={fetchLedger} />
            </div>
          ) : !ledgerData?.entries?.length ? (
            <div className="empty-state">
              <svg
                className="empty-state-icon"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
                />
              </svg>
              <p className="empty-state-title">No ledger entries yet</p>
              <p className="empty-state-desc">Transactions will appear here</p>
            </div>
          ) : (
            <div className="px-6 py-4 space-y-2">
              {ledgerData.entries.map((entry, i) => (
                <div
                  key={entry._id}
                  className={`flex items-start gap-3 p-3 rounded-xl border transition-colors
                    ${
                      entry.type === 'payment' ? 'bg-emerald-50/60 border-emerald-100' : entry.type === 'return' ? 'bg-info/5 border-info/20' : 'bg-brand-50/60 border-brand-100'
                    }`}
                >
                  {/* Icon */}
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

                  {/* Content */}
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
                        Balance:{' '}
                        <span className="font-semibold text-brand-700">
                          {fmtCurr(entry.balanceAfter)}
                        </span>
                      </span>
                    </div>
                    {entry.note && (
                      <p className="text-xs text-brand-400 mt-0.5 truncate">{entry.note}</p>
                    )}
                    {entry.createdBy && (
                      <p className="text-[10px] text-brand-300 mt-0.5">
                        by {entry.createdBy.firstName} {entry.createdBy.lastName}
                      </p>
                    )}
                  </div>
                </div>
              ))}

              {/* Pagination */}
              {ledgerPag && ledgerPag.totalPages > 1 && (
                <div className="flex items-center justify-between pt-3 text-xs text-brand-500">
                  <span>
                    Page {page} of {ledgerPag.totalPages}
                  </span>
                  <div className="flex gap-2">
                    <button
                      className="btn-secondary py-1 px-3 text-xs"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => p - 1)}
                    >
                      Prev
                    </button>
                    <button
                      className="btn-secondary py-1 px-3 text-xs"
                      disabled={page >= ledgerPag.totalPages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

// ══════════════════════════════════════════════════════════════════════════
// Main Customers page
// ══════════════════════════════════════════════════════════════════════════
export default function Customers() {
  const { user } = useAuth();
  const { fmtCurr } = useCurrency();
  const isAdmin = user?.role === 'admin';
  const canWrite = user?.role === 'admin' || user?.role === 'manager';

  const { t } = useTranslation();
  const [customers, setCustomers] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [search, setSearch] = useState('');
  const [filterBranch, setFilterBranch] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState(null);

  // Reset to page 1 on filter changes
  useEffect(() => {
    setPage(1);
  }, [search, filterBranch, includeInactive]);

  // Drawer
  const [selectedCustomer, setSelectedCustomer] = useState(null);

  // Create
  const [createOpen, setCreateOpen] = useState(false);

  // Edit
  const [editOpen, setEditOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);

  // Deactivate
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const [deactivateTarget, setDeactivateTarget] = useState(null);

  useEffect(() => {
    getBranches()
      .then((r) => setBranches(r.data.data))
      .catch(() => {});
  }, []);

  const fetchCustomers = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const params = { page, limit: 20 };
      if (isAdmin && filterBranch) params.branchId = filterBranch;
      if (search) params.search = search;
      if (includeInactive) params.includeInactive = true;
      const { data } = await getCustomers(params);
      setCustomers(data.data);
      setPagination(data.pagination || null);
    } catch {
      // Shown in place of the table, with "Try again"
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [isAdmin, filterBranch, search, includeInactive, page]);

  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers]);

  // ── Derived stats ──────────────────────────────────────────────────────
  const totalOutstanding = customers.reduce(
    (s, c) => s + (c.currentBalance > 0 ? c.currentBalance : 0),
    0
  );
  const withBalance = customers.filter((c) => c.currentBalance > 0).length;

  // ── Handlers ───────────────────────────────────────────────────────────
  // Form errors stay in the form (under the field, or above the buttons); only success is a toast.
  const saveNewCustomer = (values) =>
    createCustomer({
      ...values,
      openingBalance: Number(values.openingBalance || 0),
      branchId: isAdmin ? values.branchId : user?.branchId,
    });
  const afterCreate = () => {
    toast.success('Customer added');
    setCreateOpen(false);
    fetchCustomers();
  };

  const openEdit = (c, e) => {
    e.stopPropagation();
    setEditTarget(c);
    setEditOpen(true);
  };
  const saveEdit = (values) => updateCustomer(editTarget._id, values);
  const afterEdit = (values) => {
    toast.success('Customer updated');
    setEditOpen(false);
    if (selectedCustomer?._id === editTarget._id) {
      setSelectedCustomer((prev) => ({ ...prev, ...values }));
    }
    fetchCustomers();
  };

  const handleDeactivate = async () => {
    setDeactivating(true);
    try {
      await deactivateCustomer(deactivateTarget._id);
      toast.success('Customer deactivated');
      setConfirmOpen(false);
      setDeactivateTarget(null);
      if (selectedCustomer?._id === deactivateTarget._id) setSelectedCustomer(null);
      fetchCustomers();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to deactivate');
    } finally {
      setDeactivating(false);
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────
  return (
    <div className="space-y-6">
      {/* ── Header ──────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="page-title">Customers</h1>
          <p className="page-subtitle">Credit accounts and ledger management</p>
        </div>
        {canWrite && (
          <button className="btn-primary" onClick={() => setCreateOpen(true)}>
            <svg
              className="w-4 h-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            Add customer
          </button>
        )}
      </div>

      {/* ── Stats strip ──────────────────────────────────────────────── */}
      {!loading && !loadFailed && customers.length > 0 && (
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: 'Total Customers', value: customers.length, color: 'bg-primary-500' },
            { label: 'With Balance', value: withBalance, color: 'bg-amber-400' },
            {
              label: 'Outstanding',
              value: `${Number(totalOutstanding).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`,
              color: 'bg-rose-400',
            },
          ].map((s) => (
            <div key={s.label} className="card p-4 relative overflow-hidden">
              <div className={`absolute left-0 top-3 bottom-3 w-1 rounded-r-full ${s.color}`} />
              <p className="text-[10px] font-bold text-brand-500 uppercase tracking-wider pl-3">
                {s.label}
              </p>
              <p className="text-2xl font-extrabold text-brand-900 tracking-tight pl-3 mt-0.5 dark:text-fg">
                {s.value}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* ── Filters ───────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-end gap-3">
        <Input
          label="Search"
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          wrapperClassName="w-52"
          placeholder="Name…"
          size="sm"
        />
        {isAdmin && (
          <div>
            <label className="label">Branch</label>
            <CustomSelect
              value={filterBranch}
              onChange={(e) => setFilterBranch(e.target.value)}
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
        <label className="flex items-center gap-2 text-sm text-brand-600 cursor-pointer select-none mb-0.5">
          <input
            type="checkbox"
            checked={includeInactive}
            onChange={(e) => setIncludeInactive(e.target.checked)}
            className="rounded border-brand-300 text-primary-600 focus:ring-primary-400"
          />
          Show inactive
        </label>
      </div>

      {/* ── Table ─────────────────────────────────────────────────────── */}
      <div className="card overflow-hidden">
        {loading ? (
          <table className="min-w-full">
            <tbody>
              {[1, 2, 3, 4].map((i) => (
                <SkeletonRow key={i} />
              ))}
            </tbody>
          </table>
        ) : loadFailed ? (
          <div className="p-5">
            <FormError message={t('customerForms.loadCustomersFailed')} onRetry={fetchCustomers} />
          </div>
        ) : customers.length === 0 ? (
          <div className="empty-state">
            <svg className="empty-state-icon" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"
              />
            </svg>
            <p className="empty-state-title">No customers found</p>
            <p className="empty-state-desc">
              {search ? `No results for "${search}"` : 'Add your first credit customer'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-brand-100 dark:divide-border">
              <thead>
                <tr>
                  {['Customer', 'Phone', 'Address', 'Opening', 'Balance', 'Status', ''].map((h) => (
                    <th key={h} className="table-th">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-brand-50 dark:bg-surface-raised dark:divide-border">
                {customers.map((c) => (
                  <tr
                    key={c._id}
                    onClick={() => setSelectedCustomer(c)}
                    className="table-row cursor-pointer"
                  >
                    <td className="table-td">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-primary-600 flex items-center justify-center text-xs font-bold text-white shrink-0">
                          {c.name[0].toUpperCase()}
                        </div>
                        <span className="font-semibold text-brand-900 text-sm dark:text-fg">{c.name}</span>
                      </div>
                    </td>
                    <td className="table-td">{c.phone || '—'}</td>
                    <td className="table-td max-w-[140px] truncate text-brand-500">
                      {c.address || '—'}
                    </td>
                    <td className="table-td text-brand-500">{fmtCurr(c.openingBalance)}</td>
                    <td className="table-td">
                      <span
                        className={`font-bold text-sm ${c.currentBalance > 0 ? 'text-amber-700' : 'text-emerald-600'}`}
                      >
                        {fmtCurr(c.currentBalance)}
                      </span>
                    </td>
                    <td className="table-td">
                      <span className={c.isActive ? 'badge-active' : 'badge-inactive'}>
                        {c.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="table-td" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center gap-1.5">
                        <Link
                          to={`/customers/${c._id}/ledger`}
                          className="btn-secondary py-1 px-2.5 text-xs text-brand-700 hover:text-brand-900 dark:hover:text-fg"
                        >
                          Ledger
                        </Link>
                        <button
                          className="btn-secondary py-1 px-2.5 text-xs"
                          onClick={(e) => openEdit(c, e)}
                        >
                          Edit
                        </button>
                        {c.isActive && canWrite && (
                          <button
                            className="btn-danger py-1 px-2.5 text-xs"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeactivateTarget(c);
                              setConfirmOpen(true);
                            }}
                          >
                            Deactivate
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pagination && pagination.totalPages > 1 && (
          <Pagination pagination={pagination} onPageChange={setPage} />
        )}
      </div>

      {/* ── Detail drawer ─────────────────────────────────────────────── */}
      {selectedCustomer && (
        <CustomerDetailDrawer
          customer={selectedCustomer}
          branches={branches}
          userRole={user?.role}
          allowedBranchId={user?.branchId}
          onClose={() => setSelectedCustomer(null)}
          onCustomerUpdated={fetchCustomers}
        />
      )}

      {/* ── Modals ────────────────────────────────────────────────────── */}
      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="Add customer">
        <CustomerCreateForm
          branches={branches}
          isAdmin={isAdmin}
          allowedBranchId={user?.branchId}
          onSave={saveNewCustomer}
          onSaved={afterCreate}
          onCancel={() => setCreateOpen(false)}
        />
      </Modal>

      <Modal isOpen={editOpen} onClose={() => setEditOpen(false)} title="Edit customer">
        <CustomerEditForm
          customer={editTarget}
          onSave={saveEdit}
          onSaved={afterEdit}
          onCancel={() => setEditOpen(false)}
        />
      </Modal>

      <ConfirmDialog
        isOpen={confirmOpen}
        onClose={() => {
          setConfirmOpen(false);
          setDeactivateTarget(null);
        }}
        onConfirm={handleDeactivate}
        loading={deactivating}
        title="Deactivate customer"
        message={`Deactivate "${deactivateTarget?.name}"? They won't appear in credit sale or payment forms.`}
      />
    </div>
  );
}
