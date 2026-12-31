import { useState, useEffect, useCallback, useContext } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { noticeIfSavedLate, savedEntry } from './dayclose/afterCloseNotice';
import {
  Badge,
  Button,
  Checkbox,
  FormError,
  Input as DsInput,
  MoneyInput,
  RowActions,
} from '../design-system';
import { BranchFilter, SearchFilter } from './filters/FilterParts';
import { ALREADY_SAVED, AlreadySaved, useForm, useFormInUrl, useSaveOnce } from '../forms';
import { CustomerCreateForm, CustomerEditForm } from './customers/CustomerForms';
import {
  noteRule,
  overpaymentMessage,
  paymentAmountRule,
} from './customers/customerFormRules';
import { useAuth } from '../context/AuthContext';
import { lowersBalance, entryTone } from '../utils/ledgerTypes';
import { EntryBadge, EntryIcon } from './customers/EntryBadge';
import WriteOffDialog from './customers/WriteOffDialog';
import { canWriteOff } from './customers/writeOffRules';
import { customerTotals } from './customers/customerTotals';
import { useServerList } from '../utils/useServerList';
import { useCurrency } from '../utils/currency';
import {
  getCustomers,
  createCustomer,
  updateCustomer,
} from '../services/customerService';
import { getBranches } from '../services/branchService';
import { SlipPanel } from './slips/Slip';
import { paymentSlip, undoSlip } from './slips/slip';
import { UndoPaymentForm } from './undo/UndoPaymentDialog';
import UndoneMark from './undo/UndoneMark';
import { markUndone } from './undo/undoRules';
import { recordPayment, getCustomerLedger } from '../services/paymentService';
import MoneyAccountPicker from './accounts/MoneyAccountPicker';
import { can as canDo } from '../utils/features';
import { refreshHome } from '../utils/refreshHome';
import { accountField } from '../services/moneyAccountService';
import Modal from '../components/ui/Modal';
import SwitchOffDialog from './customers/SwitchOffDialog';
import SwitchedOffBadge from './customers/SwitchedOffBadge';
import TurnOnDialog from './customers/TurnOnDialog';
import Spinner from '../components/ui/Spinner';
import Pagination from '../components/ui/Pagination';
import { formatDate } from '../utils/dates';

// ── Helpers ───────────────────────────────────────────────────────────────
const fmtd = (d) => formatDate(d);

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

// ══════════════════════════════════════════════════════════════════════════
// Quick payment (inside the drawer): amount up to the balance, optional note
// ══════════════════════════════════════════════════════════════════════════
function QuickPaymentForm({ customerId, branchId, balance, onDone, onRefresh, onCancel }) {
  const { fmtCurr } = useCurrency();
  const { t } = useTranslation();
  const once = useSaveOnce({ refresh: onRefresh }); // one key as long as the form is open
  const { field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: { amount: '', note: '', moneyAccountId: '' },
    validate: { amount: paymentAmountRule(balance, fmtCurr), note: noteRule },
    onSubmit: async (values, { setFieldError }) => {
      let res;
      try {
        const body = {
          customerId,
          amount: Number(values.amount),
          branchId,
          note: values.note || null,
          ...accountField('moneyAccountId', values.moneyAccountId),
        };
        res = await once.send((key) => recordPayment(body, key));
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

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="px-6 py-4 bg-surface-raised border-b border-border space-y-3"
    >
      <p className="text-xs font-bold text-fg">{t('customers.page.quick.title')}</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <MoneyInput label={t('customers.page.quick.amount')} required autoFocus placeholder="0.00" {...field('amount')} />
        <DsInput label={t('customers.page.quick.note')} maxLength={500} placeholder={t('customers.page.quick.optional')} {...field('note')} />
      </div>
      <MoneyAccountPicker
        branchId={branchId}
        label={t('moneyAccounts.picker.receivedIn')}
        {...field('moneyAccountId')}
      />
      <AlreadySaved once={once} onFinish={onCancel} onAnother={handleSubmit} />
      <FormError ref={formErrorRef} message={formError} />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" size="sm" onClick={onCancel} disabled={submitting}>
          {t('customers.page.quick.cancel')}
        </Button>
        <Button type="submit" size="sm" loading={submitting} disabled={Boolean(once.saved)}>
          {t('customers.page.quick.record')}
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
  startPaying = false,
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
  const [showPay, setShowPay] = useState(startPaying);
  const { user } = useAuth();
  const [slip, setSlip] = useState(null); // offered after a payment was saved
  const [undoing, setUndoing] = useState(null); // the payment being undone (owner only)
  // The drawer covers dialogs, so the question opens inside it
  const startUndo = (entry) => {
    setShowPay(false);
    setSlip(null);
    setUndoing(entry);
  };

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

  const afterPayment = (data) => {
    toast.success(t('customers.page.toast.paymentRecorded'));
    noticeIfSavedLate(savedEntry(data));
    setSlip(paymentSlip(data, { customer, user }));
    setShowPay(false);
    refreshAfterPayment();
  };

  const refreshAfterPayment = () => {
    setPage(1);
    fetchLedger();
    onCustomerUpdated(); // refresh parent list
  };

  const balance = ledgerData?.customer?.currentBalance ?? customer.currentBalance;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex">
      {/* Backdrop */}
      <div className="flex-1 bg-black/50 backdrop-blur-sm" onClick={onClose} />

      {/* Drawer */}
      <div className="w-full max-w-lg bg-surface-raised h-full flex flex-col shadow-card-lg overflow-hidden">
        {/* ── Header ──────────────────────────────────────────────── */}
        <div className="flex items-start justify-between px-6 py-5 border-b border-border bg-surface">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-primary flex items-center justify-center text-lg font-bold text-primary-foreground shrink-0">
              {customer.name[0].toUpperCase()}
            </div>
            <div>
              <h2 className="text-base font-bold text-fg">{customer.name}</h2>
              <p className="text-xs text-muted mt-0.5"><bdi dir="ltr">{customer.phone || t('customers.page.drawer.noPhone')}</bdi></p>
              {customer.address && <p className="text-xs text-muted">{customer.address}</p>}
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label={t('customers.page.drawer.close')}
            className="p-1.5 rounded-lg text-muted hover:bg-fg/5 transition-colors"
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
          className={`px-6 py-4 flex items-center justify-between ${balance > 0 ? 'bg-warning/10 border-b border-warning/20' : 'bg-success/10 border-b border-success/20'}`}
        >
          <div>
            <p className="text-xs font-bold text-muted">
              {t('customers.page.drawer.currentBalance')}
            </p>
            <p
              className={`text-3xl font-extrabold tracking-tight mt-0.5 ${balance > 0 ? 'text-warning' : 'text-success'}`}
            >
              <bdi dir="ltr">{fmtCurr(balance)}</bdi>
            </p>
            <p className="text-xs text-muted mt-0.5">{t('customers.page.drawer.opening', { amount: fmtCurr(customer.openingBalance) })}</p>
          </div>
          <div className="flex flex-col gap-2 items-end">
            {balance > 0 && (
              <Button variant="primary"
                onClick={() => {
                  setUndoing(null);
                  setShowPay(!showPay);
                }}
              >
                {showPay ? t('customers.page.drawer.cancel') : t('customers.page.drawer.recordPayment')}
              </Button>
            )}
            <span
              className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold ${customer.isActive ? 'badge-active' : 'badge-inactive'}`}
            >
              {customer.isActive ? t('common.active') : t('customers.switchedOff')}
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
            onRefresh={refreshAfterPayment}
            onCancel={() => setShowPay(false)}
          />
        )}
        {undoing && (
          <div className="overflow-y-auto border-b border-border bg-surface-raised px-6 py-4">
            <h3 className="mb-2 text-body-sm font-semibold text-fg">{t('undo.payment.title')}</h3>
            <UndoPaymentForm
              key={undoing._id}
              payment={undoing}
              customerName={customer.name}
              onDone={(data) => {
                setUndoing(null);
                setSlip(data ? undoSlip(data, { customer, user }) : null);
              }}
              onRefresh={refreshAfterPayment}
              onCancel={() => setUndoing(null)}
            />
          </div>
        )}
        {slip && !showPay && !undoing && (
          <div className="overflow-y-auto border-b border-border bg-surface-raised px-6 py-4">
            <h3 className="mb-2 text-body-sm font-semibold text-fg">{t(`slips.${slip.kind}.title`)}</h3>
            <SlipPanel slip={slip} onDone={() => setSlip(null)} />
          </div>
        )}

        {/* ── Ledger timeline ───────────────────────────────────────── */}
        <div className="flex-1 overflow-y-auto">
          <div className="px-6 py-3 flex items-center justify-between sticky top-0 bg-surface-raised border-b border-border z-10">
            <h3 className="text-xs font-bold text-fg">
              {t('customers.page.drawer.history')}
              {ledgerPag && (
                <span className="ms-2 font-normal text-muted">({t('customers.page.drawer.entries', { count: ledgerPag.total })})</span>
              )}
            </h3>
          </div>

          {ledgerLoading ? (
            <div className="flex justify-center py-10">
              <Spinner size="lg" className="text-primary" />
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
              <p className="empty-state-title">{t('customers.page.drawer.noEntries')}</p>
              <p className="empty-state-desc">{t('customers.page.drawer.noEntriesHint')}</p>
            </div>
          ) : (
            <div className="px-6 py-4 space-y-2">
              {markUndone(ledgerData.entries).map((entry) => (
                <div
                  key={entry._id}
                  className={`flex items-start gap-3 p-3 rounded-xl border transition-colors
                    ${entryTone(entry.type).box}`}
                >
                  {/* Icon */}
                  <EntryIcon type={entry.type} />

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex flex-wrap items-center gap-1">
                        <EntryBadge type={entry.type} />
                        {entry.undone && <Badge>{t('undo.mark.undone')}</Badge>}
                      </span>
                      <span className="text-[10px] text-muted">{fmtd(entry.createdAt)}</span>
                    </div>
                    <div className="flex items-baseline justify-between mt-1">
                      <span
                        className={`text-sm font-bold ${entryTone(entry.type).text}`}
                      >
                        <bdi dir="ltr">
                          {lowersBalance(entry.type) ? '−' : '+'}
                          {fmtCurr(entry.amount)}
                        </bdi>
                      </span>
                      <span className="text-xs text-muted">
                        {t('customers.page.drawer.balance')}{' '}
                        <span className="font-semibold text-fg" dir="ltr">
                          {fmtCurr(entry.balanceAfter)}
                        </span>
                      </span>
                    </div>
                    {entry.note && (
                      <p className="text-xs text-muted mt-0.5 truncate">{entry.note}</p>
                    )}
                    {entry.createdBy && (
                      <p className="text-[10px] text-muted mt-0.5">
                        {t('customers.page.drawer.by', { name: `${entry.createdBy.firstName} ${entry.createdBy.lastName}` })}
                      </p>
                    )}
                    <UndoneMark undone={entry.undone} />
                    {userRole === 'admin' && entry.type === 'payment' && !entry.undone && (
                      <Button
                        variant="secondary"
                        className="mt-2 text-danger"
                        aria-label={t('undo.payment.openFor', { amount: fmtCurr(entry.amount), date: fmtd(entry.createdAt) })}
                        onClick={() => startUndo(entry)}
                      >
                        {t('undo.action')}
                      </Button>
                    )}
                  </div>
                </div>
              ))}

              {/* Pagination */}
              {ledgerPag && ledgerPag.totalPages > 1 && (
                <div className="flex items-center justify-between pt-3 text-xs text-muted">
                  <span>
                    {t('customers.page.drawer.pageOf', { page, pages: ledgerPag.totalPages })}
                  </span>
                  <div className="flex gap-2">
                    <Button variant="secondary"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => p - 1)}
                    >
                      {t('customers.page.drawer.prev')}
                    </Button>
                    <Button variant="secondary"
                      disabled={page >= ledgerPag.totalPages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      {t('customers.page.drawer.next')}
                    </Button>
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
  const { user, permissions } = useAuth();
  const { fmtCurr } = useCurrency();
  const isAdmin = user?.role === 'admin';
  // What the person may do comes from their access rights (the owner can change them), not from the role name
  const can = (action) => canDo(user, permissions, 'customers', action);
  const canCreate = can('create');
  const canEdit = can('edit');
  const canDeactivate = can('deactivate');

  const { t } = useTranslation();
  const [customers, setCustomers] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [filterBranch, setFilterBranch] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);
  const { text, setText, search, page, setPage, startRequest } = useServerList([filterBranch, includeInactive]);
  const [pagination, setPagination] = useState(null);
  // The cards at the top: everyone who matches, not only this page
  const [totals, setTotals] = useState(null);

  // Drawer
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [startPaying, setStartPaying] = useState(false); // open it on the payment form
  const openCustomer = (c, paying = false) => {
    setStartPaying(paying);
    setSelectedCustomer(c);
  };

  // Create (?new=1)
  const [adding, setAdding] = useFormInUrl('new', canCreate);
  const qc = useContext(QueryClientContext);

  // Edit
  const [editOpen, setEditOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);

  // Write off (owner only)
  const [writeOffTarget, setWriteOffTarget] = useState(null);

  // Switch off / back on
  const [switchOffTarget, setSwitchOffTarget] = useState(null);
  const [reactivateTarget, setReactivateTarget] = useState(null);

  useEffect(() => {
    getBranches()
      .then((r) => setBranches(r.data.data))
      .catch(() => {});
  }, []);

  const fetchCustomers = useCallback(async () => {
    const isCurrent = startRequest();
    setLoading(true);
    setLoadFailed(false);
    try {
      const params = { page, limit: 20 };
      if (isAdmin && filterBranch) params.branchId = filterBranch;
      if (search) params.search = search;
      if (includeInactive) params.includeInactive = true;
      const { data } = await getCustomers(params);
      if (!isCurrent()) return;
      setCustomers(data.data);
      setPagination(data.pagination || null);
      setTotals(customerTotals(data));
    } catch {
      if (!isCurrent()) return;
      // Shown in place of the table, with "Try again"
      setLoadFailed(true);
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [isAdmin, filterBranch, search, includeInactive, page, startRequest]);

  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers]);

  // ── Handlers ───────────────────────────────────────────────────────────
  // A customer or a balance changed: this list and Home
  const refreshCustomers = () => {
    fetchCustomers();
    refreshHome(qc);
  };
  // Form errors stay in the form (under the field, or above the buttons); only success is a toast.
  const saveNewCustomer = (values) =>
    createCustomer({
      ...values,
      openingBalance: Number(values.openingBalance || 0),
      branchId: isAdmin ? values.branchId : user?.branchId,
    });
  const afterCreate = () => {
    toast.success(t('customers.page.toast.added'));
    setAdding(null);
    refreshCustomers();
  };
  // An old customer turned back on from the Add form (the form already said so in a message)
  const afterReactivateFromForm = () => {
    setAdding(null);
    refreshCustomers();
  };

  const openEdit = (c, e) => {
    e?.stopPropagation();
    setEditTarget(c);
    setEditOpen(true);
  };
  const saveEdit = (values) => updateCustomer(editTarget._id, values);
  const afterEdit = (values) => {
    toast.success(t('customers.page.toast.updated'));
    setEditOpen(false);
    if (selectedCustomer?._id === editTarget._id) {
      setSelectedCustomer((prev) => ({ ...prev, ...values }));
    }
    refreshCustomers();
  };

  const afterSwitchOff = (c) => {
    toast.success(t('customers.page.toast.deactivated'));
    setSwitchOffTarget(null);
    if (selectedCustomer?._id === c._id) setSelectedCustomer(null);
    refreshCustomers();
  };

  // ── Render ─────────────────────────────────────────────────────────────
  return (
    <div className="space-y-6">
      {/* ── Header ──────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="page-title">{t('customers.page.title')}</h1>
          <p className="page-subtitle">{t('customers.page.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        {isAdmin && (
          <Button asChild variant="secondary">
            <Link to="/customers/write-offs">
              {t('customers.writeOffs.link')}
            </Link>
          </Button>
        )}
        {canCreate && (
          <Button variant="primary" onClick={() => setAdding('1')}>
            {t('customers.page.add')}
          </Button>
        )}
        </div>
      </div>

      {/* ── Stats strip ──────────────────────────────────────────────── */}
      {/* They stay while a search loads, so the search box does not jump */}
      {totals && !loadFailed && (totals.count > 0 || search || filterBranch) && (
        <section aria-label={t('customers.page.title')} aria-busy={loading} data-testid="customer-totals">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[
            { label: t('customers.page.stats.total'), value: totals.count.toLocaleString(), color: 'bg-primary' },
            { label: t('customers.page.stats.withBalance'), value: totals.withBalance.toLocaleString(), color: 'bg-warning', pageOnly: totals.pageOnly },
            {
              label: t('customers.page.stats.outstanding'),
              value: Number(totals.outstanding).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 }),
              color: 'bg-danger',
              pageOnly: totals.pageOnly,
              className: 'col-span-2 sm:col-span-1',
            },
          ].map((s) => (
            <div key={s.label} className={`card p-4 relative overflow-hidden ${s.className ?? ''}`}>
              <div className={`absolute start-0 top-3 bottom-3 w-1 rounded-e-full ${s.color}`} />
              <p className="text-[10px] font-bold text-muted ps-3">
                {s.label}
              </p>
              <p className="text-2xl font-extrabold text-fg tracking-tight ps-3 mt-0.5">
                <bdi dir="ltr">{s.value}</bdi>
              </p>
              {s.pageOnly && <p className="ps-3 text-caption text-muted">{t('filters.thisPageOnly')}</p>}
            </div>
          ))}
        </div>
        {(search || filterBranch) && <p className="mt-2 text-caption text-muted">{t('filters.totalsForFilters')}</p>}
        </section>
      )}

      {/* ── Filters ───────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-end gap-3">
        <SearchFilter
          className="w-full sm:w-64"
          placeholder={t('filters.customerOrPhone')}
          value={text}
          onChange={setText}
        />
        {isAdmin && <BranchFilter value={filterBranch} onChange={setFilterBranch} branches={branches} />}
        <Checkbox label={t('filters.showInactive')} checked={includeInactive} onChange={setIncludeInactive} />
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
            <p className="empty-state-title">{t('customers.page.empty.title')}</p>
            <p className="empty-state-desc">
              {search ? t('customers.page.empty.noResults', { q: search }) : t('customers.page.empty.addFirst')}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-border">
              <thead>
                <tr>
                  {[t('customers.page.cols.customer'), t('customers.page.cols.phone'), t('customers.page.cols.address'), t('customers.page.cols.opening'), t('customers.page.cols.balance'), t('customers.page.cols.status'), ''].map((h, i) => (
                    <th key={i} className="table-th">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="bg-surface-raised divide-y divide-border">
                {customers.map((c) => (
                  <tr
                    key={c._id}
                    onClick={() => openCustomer(c)}
                    className="table-row cursor-pointer"
                  >
                    <td className="table-td">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-xs font-bold text-primary-foreground shrink-0">
                          {c.name[0].toUpperCase()}
                        </div>
                        <div>
                          <span className="font-semibold text-fg text-sm">{c.name}</span>
                          {/* On a phone the Status column is out of sight */}
                          <SwitchedOffBadge customer={c} className="ms-2 md:hidden" />
                        </div>
                      </div>
                    </td>
                    <td className="table-td"><bdi dir="ltr">{c.phone || '—'}</bdi></td>
                    <td className="table-td max-w-[140px] truncate text-muted">
                      {c.address || '—'}
                    </td>
                    <td className="table-td text-muted"><bdi dir="ltr">{fmtCurr(c.openingBalance)}</bdi></td>
                    <td className="table-td">
                      <span
                        className={`font-bold text-sm ${c.currentBalance > 0 ? 'text-warning' : 'text-success'}`}
                      >
                        <bdi dir="ltr">{fmtCurr(c.currentBalance)}</bdi>
                      </span>
                    </td>
                    <td className="table-td">
                      <span className={c.isActive ? 'badge-active' : 'badge-inactive'}>
                        {c.isActive ? t('common.active') : t('customers.switchedOff')}
                      </span>
                    </td>
                    <td className="table-td py-1 text-end">
                      <RowActions
                        name={c.name}
                        actions={[
                          {
                            id: 'ledger',
                            label: t('rowActions.customer.ledger'),
                            icon: 'ledger',
                            href: `/customers/${c._id}/ledger`,
                          },
                          {
                            id: 'edit',
                            label: t('rowActions.customer.edit'),
                            icon: 'edit',
                            hidden: !canEdit,
                            onSelect: () => openEdit(c),
                          },
                          {
                            id: 'writeoff',
                            label: t('rowActions.customer.writeoff'),
                            icon: 'deactivate',
                            danger: true,
                            hidden: !canWriteOff(user?.role, c.currentBalance),
                            onSelect: () => setWriteOffTarget(c),
                          },
                          {
                            id: 'deactivate',
                            label: t('rowActions.customer.deactivate'),
                            icon: 'deactivate',
                            danger: true,
                            hidden: !(c.isActive && canDeactivate),
                            onSelect: () => setSwitchOffTarget(c),
                          },
                          {
                            id: 'reactivate',
                            label: t('rowActions.customer.reactivate'),
                            icon: 'reactivate',
                            hidden: !(!c.isActive && canDeactivate),
                            onSelect: () => setReactivateTarget(c),
                          },
                        ]}
                      />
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
          startPaying={startPaying}
          branches={branches}
          userRole={user?.role}
          allowedBranchId={user?.branchId}
          onClose={() => setSelectedCustomer(null)}
          onCustomerUpdated={refreshCustomers}
        />
      )}

      {/* ── Modals ────────────────────────────────────────────────────── */}
      <Modal isOpen={Boolean(adding)} onClose={() => setAdding(null)} title={t('customers.page.addTitle')}>
        <CustomerCreateForm
          branches={branches}
          isAdmin={isAdmin}
          allowedBranchId={user?.branchId}
          onSave={saveNewCustomer}
          onSaved={afterCreate}
          onReactivated={afterReactivateFromForm}
          onCancel={() => setAdding(null)}
        />
      </Modal>

      <Modal isOpen={editOpen} onClose={() => setEditOpen(false)} title={t('customers.page.editTitle')}>
        <CustomerEditForm
          customer={editTarget}
          onSave={saveEdit}
          onSaved={afterEdit}
          onCancel={() => setEditOpen(false)}
        />
      </Modal>

      <TurnOnDialog
        customer={reactivateTarget}
        onOpenChange={(o) => !o && setReactivateTarget(null)}
        onDone={() => {
          setReactivateTarget(null);
          refreshCustomers();
        }}
      />

      <WriteOffDialog
        customer={isAdmin ? writeOffTarget : null}
        onOpenChange={(o) => !o && setWriteOffTarget(null)}
        onDone={() => {
          setWriteOffTarget(null);
          toast.success(t('customers.writeOff.toast.done'));
          refreshCustomers();
        }}
        onRefresh={fetchCustomers}
      />

      {switchOffTarget && (
        <SwitchOffDialog
          key={switchOffTarget._id}
          customer={switchOffTarget}
          isOwner={isAdmin}
          canPay={canDo(user, permissions, 'payments', 'record')}
          canSell={canDo(user, permissions, 'sales', 'create')}
          onClose={() => setSwitchOffTarget(null)}
          onDone={afterSwitchOff}
          onStale={fetchCustomers}
          onRecordPayment={(c) => {
            setSwitchOffTarget(null);
            openCustomer(c, true);
          }}
          onWriteOff={(c) => {
            setSwitchOffTarget(null);
            setWriteOffTarget(c);
          }}
        />
      )}
    </div>
  );
}
