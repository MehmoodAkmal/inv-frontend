import { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { noticeIfSavedLate, savedEntry } from './dayclose/afterCloseNotice';
import { Button, FormError, Input as DsInput, MoneyInput, NativeSelect } from '../design-system';
import SlipDialog from './slips/Slip';
import { paymentSlip } from './slips/slip';
import MoneyAccountPicker from './accounts/MoneyAccountPicker';
import { accountField } from '../services/moneyAccountService';
import { ALREADY_SAVED, AlreadySaved, required, useForm, useSaveOnce, validateWith } from '../forms';
import { noteRule, overpaymentMessage, paymentAmountRule } from './customers/customerFormRules';
import { BranchFilter, SearchFilter } from './filters/FilterParts';
import { useServerList } from '../utils/useServerList';
import { useAuth } from '../context/AuthContext';
import { payableCustomers, percentOf } from './customers/paymentRules';
import SwitchedOffBadge from './customers/SwitchedOffBadge';
import { useCurrency } from '../utils/currency';
import {
  recordPayment,
  getOutstandingBalance,
} from '../services/paymentService';
import { getCustomers } from '../services/customerService';
import { getBranches } from '../services/branchService';
import Modal from '../components/ui/Modal';
import Spinner from '../components/ui/Spinner';
import Pagination from '../components/ui/Pagination';

// Someone switched off may still owe money (older records): it can be collected too
const WITH_SWITCHED_OFF = { includeInactive: true };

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
  onRefresh,
  onCancel,
}) {
  const { fmtCurr } = useCurrency();
  const once = useSaveOnce({ refresh: onRefresh }); // one key as long as the form is open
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

  const { t } = useTranslation();
  const { values, field, setValue, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: {
      branchId: isAdmin ? '' : (allowedBranchId ?? ''),
      customerId: initialCustomerId ?? '',
      amount: '',
      referenceSaleId: '',
      note: '',
      moneyAccountId: '',
    },
    validate,
    onSubmit: async (v, { setFieldError }) => {
      let res;
      try {
        const body = {
          branchId: v.branchId || allowedBranchId,
          customerId: v.customerId,
          amount: Number(v.amount),
          referenceSaleId: v.referenceSaleId || null,
          note: v.note || null,
          ...accountField('moneyAccountId', v.moneyAccountId),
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
      onDone(res?.data?.data, selected); // data: { entry, currentBalance, customerBalanceAt }
    },
  });

  const selected = customers.find((c) => c._id === values.customerId);
  const branchField = field('branchId');

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {isAdmin ? (
        <NativeSelect
          label={t('paymentsPage.form.branch')}
          required
          placeholder={t('paymentsPage.form.selectBranch')}
          options={branches
            .filter((b) => b.isActive)
            .map((b) => ({ value: b._id, label: b.name }))}
          {...branchField}
          onChange={(id) => {
            branchField.onChange(id);
            setValue('moneyAccountId', '');
          }}
        />
      ) : (
        <DsInput
          label={t('paymentsPage.form.branch')}
          value={branches.find((b) => b._id === allowedBranchId)?.name ?? '—'}
          disabled
          readOnly
        />
      )}

      <NativeSelect
        label={t('paymentsPage.form.customer')}
        required
        placeholder={t('paymentsPage.form.selectCustomer')}
        hint={selected ? t('paymentsPage.form.outstanding', { amount: fmtCurr(selected.currentBalance) }) : undefined}
        options={customers.map((c) => ({
          value: c._id,
          label: `${c.name}${c.isActive === false ? ` (${t('customers.switchedOff')})` : ''}${c.phone ? ` — ${c.phone}` : ''} · ${t('paymentsPage.form.owes', { amount: fmtCurr(c.currentBalance) })}`,
        }))}
        {...field('customerId')}
      />

      <MoneyInput label={t('paymentsPage.form.amount')} required placeholder="0.00" {...field('amount')} />

      <MoneyAccountPicker
        showWhenEmpty
        branchId={values.branchId || allowedBranchId}
        label={t('moneyAccounts.picker.receivedIn')}
        {...field('moneyAccountId')}
      />

      <DsInput label={t('paymentsPage.form.note')} maxLength={500} placeholder={t('paymentsPage.form.optional')} {...field('note')} />

      <AlreadySaved once={once} onFinish={onCancel} onAnother={handleSubmit} />
      <FormError ref={formErrorRef} message={formError} />
      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          {t('paymentsPage.form.cancel')}
        </Button>
        <Button type="submit" loading={submitting} disabled={Boolean(once.saved)}>
          {t('paymentsPage.form.record')}
        </Button>
      </div>
    </form>
  );
}

// ══════════════════════════════════════════════════════════════════════════
// Main Payments page
// ══════════════════════════════════════════════════════════════════════════
export default function Payments() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { fmtCurr } = useCurrency();
  const isAdmin = user?.role === 'admin';
  const canRecord = ['admin', 'manager', 'cashier'].includes(user?.role);

  const [branches, setBranches] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [outstanding, setOutstanding] = useState([]);
  const [outLoading, setOutLoading] = useState(true);
  const [outFailed, setOutFailed] = useState(false);
  const [filterBranch, setFilterBranch] = useState('');
  const { text, setText, search: searchCustomer, page, setPage, startRequest } = useServerList([filterBranch]);
  const [pagination, setPagination] = useState(null);
  const [summary, setSummary] = useState(null);

  // Record payment modal
  const [payOpen, setPayOpen] = useState(false);
  const [slip, setSlip] = useState(null); // offered after a payment was saved
  const [preselectedCustomer, setPreselectedCustomer] = useState(null);

  // Load reference data
  useEffect(() => {
    getBranches()
      .then((r) => setBranches(r.data.data))
      .catch(() => {});
    getCustomers(WITH_SWITCHED_OFF)
      .then((r) => setCustomers(r.data.data))
      .catch(() => {});
  }, []);

  const fetchOutstanding = useCallback(async () => {
    const isCurrent = startRequest();
    setOutLoading(true);
    setOutFailed(false);
    try {
      const params = { page, limit: 20 };
      if (isAdmin && filterBranch) params.branchId = filterBranch;
      if (searchCustomer) params.search = searchCustomer;
      const { data } = await getOutstandingBalance(params);
      if (!isCurrent()) return;
      setOutstanding(data.data || []);
      setPagination(data.pagination || null);
      if (data.summary) {
        setSummary(data.summary);
      }
    } catch {
      if (!isCurrent()) return;
      // Shown in place of the table, with "Try again"
      setOutFailed(true);
    } finally {
      if (isCurrent()) setOutLoading(false);
    }
  }, [isAdmin, filterBranch, searchCustomer, page, startRequest]);

  useEffect(() => {
    fetchOutstanding();
  }, [fetchOutstanding]);

  const afterPayment = (data, customer) => {
    toast.success(t('paymentsPage.recorded'));
    noticeIfSavedLate(savedEntry(data));
    setSlip(paymentSlip(data, { customer, user }));
    setPayOpen(false);
    setPreselectedCustomer(null);
    refreshAfterPayment();
  };

  const refreshAfterPayment = () => {
    fetchOutstanding();
    getCustomers(WITH_SWITCHED_OFF)
      .then((r) => setCustomers(r.data.data))
      .catch(() => {});
  };

  const openPayFor = (customerId, e) => {
    e?.stopPropagation();
    setPreselectedCustomer(customerId);
    setPayOpen(true);
  };

  const payable = useMemo(() => payableCustomers(customers, outstanding), [customers, outstanding]);

  const totalOutstanding =
    summary?.totalOutstanding ?? outstanding.reduce((s, c) => s + (c.currentBalance || 0), 0);
  const customerCount = summary?.customerCount ?? pagination?.total ?? outstanding.length;

  return (
    <div className="space-y-6">
      {/* ── Header ──────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="page-title">{t('paymentsPage.title')}</h1>
          <p className="page-subtitle">{t('paymentsPage.subtitle')}</p>
        </div>
        {canRecord && (
          <Button variant="primary"
            onClick={() => {
              setPreselectedCustomer(null);
              setPayOpen(true);
            }}
          >
            {t('paymentsPage.record')}
          </Button>
        )}
      </div>

      {/* ── Summary banner (stays while a search loads) ──────────────────── */}
      {(!outLoading || summary) && !outFailed && (outstanding.length > 0 || customerCount > 0) && (
        <div className="card p-4 flex flex-wrap items-center gap-6">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-warning/10">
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
            </div>
            <div>
              <p className="text-[10px] font-bold text-muted">
                {t('paymentsPage.totalOutstanding')}
              </p>
              <p className="text-2xl font-extrabold text-warning tracking-tight">
                <bdi dir="ltr">{fmtCurr(totalOutstanding)}</bdi>
              </p>
            </div>
          </div>
          <div className="h-10 w-px bg-fg/10 hidden sm:block" />
          <div>
            <p className="text-[10px] font-bold text-muted">
              {t('paymentsPage.customersWithBalance')}
            </p>
            <p className="text-2xl font-extrabold text-fg tracking-tight">
              {customerCount}
            </p>
          </div>
        </div>
      )}

      {/* ── Filters Bar ─────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-end gap-3">
        <SearchFilter
          className="w-full sm:w-64"
          label={t('filters.searchCustomer')}
          placeholder={t('filters.customerOrPhone')}
          value={text}
          onChange={setText}
        />

        {isAdmin && (
          <BranchFilter
            value={filterBranch}
            onChange={setFilterBranch}
            branches={branches}
          />
        )}
      </div>

      {/* ── Outstanding table ─────────────────────────────────────────── */}
      <div className="card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border bg-surface">
          <h3 className="text-xs font-bold text-fg">
            {t('paymentsPage.tableTitle')}
          </h3>
        </div>

        {outLoading ? (
          <div className="flex justify-center py-10">
            <Spinner size="lg" className="text-primary" />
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
              {searchCustomer ? t('paymentsPage.emptyMatchTitle') : t('paymentsPage.emptyAllTitle')}
            </p>
            <p className="empty-state-desc">
              {searchCustomer
                ? t('paymentsPage.emptyMatchBody', { q: searchCustomer })
                : t('paymentsPage.emptyAllBody')}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-border">
              <thead>
                <tr>
                  {['customer', 'phone', 'balance', 'share', 'actions'].map((h) => (
                    <th key={h} className="table-th">
                      {t(`paymentsPage.cols.${h}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="bg-surface-raised divide-y divide-border">
                {outstanding.map((c) => {
                  const pct = percentOf(c, totalOutstanding);
                  return (
                    <tr key={c._id} className="table-row">
                      <td className="table-td">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-xs font-bold text-primary-foreground shrink-0">
                            {c.name[0].toUpperCase()}
                          </div>
                          <div className="flex flex-col items-start gap-0.5">
                            <span className="font-semibold text-fg text-sm">{c.name}</span>
                            <SwitchedOffBadge customer={c} />
                          </div>
                        </div>
                      </td>
                      <td className="table-td"><bdi dir="ltr">{c.phone || '—'}</bdi></td>
                      <td className="table-td">
                        <span className="text-warning font-bold text-sm">
                          <bdi dir="ltr">{fmtCurr(c.currentBalance)}</bdi>
                        </span>
                      </td>
                      <td className="table-td">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 bg-fg/10 rounded-full overflow-hidden w-20">
                            <div
                              className="h-full bg-warning rounded-full"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-xs text-muted" dir="ltr">{pct.toFixed(0)}%</span>
                        </div>
                      </td>
                      <td className="table-td">
                        <div className="flex items-center gap-1.5">
                          <Button variant="secondary"
                            onClick={() => navigate(`/customers/${c._id}/ledger`)}
                          >
                            {t('paymentsPage.ledger')}
                          </Button>
                          {canRecord && (
                            <Button variant="secondary"
                              onClick={(e) => openPayFor(c._id, e)}
                            >
                              {t('paymentsPage.pay')}
                            </Button>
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
        title={t('paymentsPage.record')}
      >
        <RecordPaymentForm
          customers={payable}
          branches={branches}
          userRole={user?.role}
          allowedBranchId={user?.branchId}
          initialCustomerId={preselectedCustomer}
          onDone={afterPayment}
          onRefresh={refreshAfterPayment}
          onCancel={() => {
            setPayOpen(false);
            setPreselectedCustomer(null);
          }}
        />
      </Modal>

      <SlipDialog slip={slip} onClose={() => setSlip(null)} />
    </div>
  );
}
