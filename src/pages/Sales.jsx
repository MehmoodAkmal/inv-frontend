import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { OtherBranchNote } from './customers/ShortPhone';
import { useAuth } from '../context/AuthContext';
import { qtyText, soldByAmount, soldInPacks, soldText } from '../utils/saleLine';
import { useSaleUnits } from '../utils/useSaleUnits';
import { useCanSeeCost } from '../utils/useCanSeeCost';
import { useCurrency } from '../utils/currency';
import { createSale, getSales, getSaleById } from '../services/saleService';
import { getBranches } from '../services/branchService';
import { getItems } from '../services/itemService';
import api from '../services/api';
import Modal from '../components/ui/Modal';
import Spinner from '../components/ui/Spinner';
import SkeletonRow from '../components/ui/SkeletonRow';
import SaleReturns, { ReturnBadge } from './sales/SaleReturns';
import ReturnDialog from './sales/ReturnDialog';
import NewSaleForm from './sales/NewSaleForm';
import { Button, DialogFooter, FormError, NativeSelect } from '../design-system';
import { BranchFilter, DateRangeFilter } from './filters/FilterParts';
import { rangeIsValid } from './filters/filterRules';
import { formatDate, formatDateTime } from '../utils/dates';
import { leftOnCredit } from './sales/saleCredit';
import { paymentLabel } from './sales/paymentLabel';
import { useServerList } from '../utils/useServerList';
import { useBusinessName } from '../utils/useBusinessName';
import { hasFeature } from '../utils/features';
import PaperPicker from '../components/PaperPicker';
import { printCounterReceipt, receiptFromSale } from './counter/receipt';

// ── Badges ────────────────────────────────────────────────────────────────
function PaymentBadge({ type, account }) {
  const { t } = useTranslation();
  return type === 'cash' ? (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-success/10 text-success">
      {paymentLabel(type, account, t)}
    </span>
  ) : (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-violet-100 text-violet-800">
      {t('filters.credit')}
    </span>
  );
}

// ── Pagination ────────────────────────────────────────────────────────────
function Pagination({ pagination, onPageChange }) {
  const { t } = useTranslation();
  if (!pagination || pagination.totalPages <= 1) return null;
  const { page, totalPages, total } = pagination;
  return (
    <div className="flex items-center justify-between px-5 py-3 border-t border-border text-sm text-muted dark:text-muted dark:border-border">
      <span>
        {t('salesPage.pageOfTotal', { page, pages: totalPages, total })}
      </span>
      <div className="flex gap-2">
        <Button variant="secondary"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          {t('salesPage.prev')}
        </Button>
        <Button variant="secondary"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          {t('salesPage.next')}
        </Button>
      </div>
    </div>
  );
}

const COLS = ['date', 'customer', 'type', 'total', 'paid', 'credit', 'by', ''];

/** Whose ledger to link to; null for another branch's customer, whose ledger staff can't open. */
const ledgerIdOf = (sale) => {
  const customer = sale?.customerId;
  if (customer?.otherBranch) return null;
  return (typeof customer === 'object' ? customer?._id : customer) || null;
};

// ── Sale detail modal ─────────────────────────────────────────────────────
export function SaleDetail({ sale, onClose, onReturn, businessName = '', branchName = '', showLedger = true }) {
  const { t } = useTranslation();
  const { fmtCurr, currencySymbol } = useCurrency();
  // Cost and batch numbers are only for people allowed to see them; the server leaves them out for everyone else
  const canSeeCost = useCanSeeCost();
  if (!sale) return null;
  const print = () =>
    printCounterReceipt(receiptFromSale(sale, branchName), { businessName, currencySymbol, copy: true });
  return (
    <div className="space-y-4">
      {/* Header info */}
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <p className="text-muted dark:text-muted">{t('salesPage.detail.date')}</p>
          <p className="font-medium"><bdi dir="ltr">{formatDateTime(sale.createdAt)}</bdi></p>
        </div>
        <div>
          <p className="text-muted dark:text-muted">{t('salesPage.detail.paymentType')}</p>
          <PaymentBadge type={sale.paymentType} account={sale.moneyAccountId} />
        </div>
        {sale.paymentType === 'cash' && sale.moneyAccountId?.name && (
          <div>
            <p className="text-muted dark:text-muted">{t('salesPage.detail.paidInto')}</p>
            <p className="font-medium">
              {sale.moneyAccountId.name}
              {sale.moneyAccountId.last4 && <bdi dir="ltr"> ····{sale.moneyAccountId.last4}</bdi>}
            </p>
          </div>
        )}
        <div>
          <p className="text-muted dark:text-muted">{t('salesPage.detail.customer')}</p>
          <p className="font-medium">{sale.customerId?.name ?? '—'}</p>
          {sale.customerId?.phone && (
            <p className="text-muted text-xs" dir="ltr">{sale.customerId.phone}</p>
          )}
          <OtherBranchNote customer={sale.customerId} className="text-muted text-xs" />
        </div>
        <div>
          <p className="text-muted dark:text-muted">{t('salesPage.detail.recordedBy')}</p>
          <p className="font-medium">
            {sale.createdBy ? `${sale.createdBy.firstName} ${sale.createdBy.lastName}` : '—'}
          </p>
        </div>
        {sale.note && (
          <div className="col-span-2">
            <p className="text-muted dark:text-muted">{t('salesPage.detail.note')}</p>
            <p className="font-medium">{sale.note}</p>
          </div>
        )}
      </div>

      {/* Line items table */}
      <div>
        <p className="text-xs font-semibold text-muted mb-2 dark:text-muted">{t('salesPage.detail.items')}</p>
        <div className="border border-border rounded-lg overflow-hidden dark:border-border">
          <table className="min-w-full divide-y divide-border text-sm dark:divide-border">
            <thead className="bg-surface dark:bg-surface">
              <tr>
                {[t('salesPage.detail.item'), t('salesPage.detail.qty'), t('salesPage.detail.unitPrice'), ...(canSeeCost ? [t('salesPage.detail.costAtSale')] : []), t('salesPage.detail.lineTotal')].map((h) => (
                  <th
                    key={h}
                    className="px-3 py-2 text-start text-xs font-semibold text-muted dark:text-muted"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="bg-surface-raised divide-y divide-border dark:bg-surface-raised dark:divide-border">
              {(sale.items ?? []).map((line, i) => (
                <tr key={i} className="border-b border-border last:border-0 dark:border-border">
                  <td className="px-3 py-2 text-fg dark:text-fg">
                    <div className="font-medium">{line.itemName}</div>
                    {canSeeCost && line.batchAllocations && line.batchAllocations.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {line.batchAllocations.map((b, bi) => (
                          <span
                            key={bi}
                            className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] money bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800"
                            title={t('salesPage.detail.batchTitle', { number: b.batchNumber, qty: qtyText(b.quantity, line.unit, t), cost: fmtCurr(b.costPrice) })}
                          >
                            {b.batchNumber || t('salesPage.detail.batch')}: <bdi dir="ltr"><bdi>{qtyText(b.quantity, line.unit, t)}</bdi> × {fmtCurr(b.costPrice)}</bdi>
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2 text-muted dark:text-muted">
                    {qtyText(line.quantity, line.unit, t)}
                    {(soldInPacks(line) || soldByAmount(line)) && (
                      <span className="block text-xs" data-testid="sold-as">
                        {soldInPacks(line) ? soldText(line, t) : t('salesPage.detail.byAmount')}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-muted dark:text-muted">
                    {fmtCurr(line.sellingPrice)}
                    {soldInPacks(line) && line.packName && (
                      <span className="block text-xs">{t(`packs.perPack.${line.packName}`, { price: fmtCurr(line.packPrice) })}</span>
                    )}
                    {line.usualPrice > 0 && Math.abs(line.usualPrice - line.sellingPrice) >= 0.005 && (
                      <span className="block text-xs">
                        {line.usualPrice > line.sellingPrice
                          ? t('salesPage.detail.belowUsual', {
                              usual: fmtCurr(line.usualPrice),
                              amount: fmtCurr(line.usualPrice - line.sellingPrice),
                            })
                          : t('counter.price.usual', { price: fmtCurr(line.usualPrice) })}
                      </span>
                    )}
                  </td>
                  {canSeeCost && (
                    <td className="px-3 py-2 text-muted money text-xs dark:text-muted">
                      {line.costPriceAtSale === undefined || line.costPriceAtSale === null ? '—' : fmtCurr(line.costPriceAtSale)}
                      {line.batchAllocations && line.batchAllocations.length > 1 && (
                        <span className="block text-[10px] text-muted font-sans">{t('salesPage.detail.fifoAvg')}</span>
                      )}
                    </td>
                  )}
                  <td className="px-3 py-2 font-medium text-fg dark:text-fg">{fmtCurr(line.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Totals summary */}
      <div className="bg-surface rounded-lg p-3 space-y-1 text-sm dark:bg-surface">
        <div className="flex justify-between text-muted dark:text-muted">
          <span>{t('salesPage.detail.subtotal')}</span>
          <span>{fmtCurr(sale.subtotal)}</span>
        </div>
        {sale.discount > 0 && (
          <div className="flex justify-between text-muted dark:text-muted">
            <span>{t('salesPage.detail.discount')}</span>
            <span dir="ltr">−{fmtCurr(sale.discount)}</span>
          </div>
        )}
        <div className="flex justify-between font-semibold text-fg border-t border-border pt-1 dark:text-fg dark:border-border">
          <span>{t('salesPage.detail.total')}</span>
          <span>{fmtCurr(sale.totalAmount)}</span>
        </div>
        <div className="flex justify-between text-muted dark:text-muted">
          <span>{t('salesPage.detail.amountPaid')}</span>
          <span>{fmtCurr(sale.amountPaid)}</span>
        </div>
        {leftOnCredit(sale) > 0 && (
          <div className="space-y-0.5 font-semibold text-warning">
            <div className="flex justify-between">
              <span>{t('salesPage.leftOnCredit')}</span>
              <span>{fmtCurr(leftOnCredit(sale))}</span>
            </div>
            {showLedger && ledgerIdOf(sale) && (
              <Link
                to={`/customers/${ledgerIdOf(sale)}/ledger`}
                className="text-xs font-medium text-primary underline"
              >
                {t('salesPage.customerLedger')}
              </Link>
            )}
          </div>
        )}
      </div>

      <SaleReturns sale={sale} onReturn={onReturn} />

      <DialogFooter>
        <PaperPicker className="me-auto" />
        <Button variant="secondary" onClick={print}>
          {t('salesPage.printReceipt')}
        </Button>
        <Button variant="secondary" onClick={onClose}>
          {t('salesPage.close')}
        </Button>
      </DialogFooter>
    </div>
  );
}

// ── Main Sales page ───────────────────────────────────────────────────────
export default function Sales() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { fmtCurr } = useCurrency();
  const isAdmin = user?.role === 'admin';
  const udhaar = hasFeature(user, 'udhaar');
  const businessName = useBusinessName({ organizationId: user?.organizationId });

  // Reference data
  const [branches, setBranches] = useState([]);
  const [items, setItems] = useState([]);
  const [customers, setCustomers] = useState([]);

  // List state
  const [sales, setSales] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  // Filters
  const [filterBranch, setFilterBranch] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterStart, setFilterStart] = useState('');
  const [filterEnd, setFilterEnd] = useState('');
  const { page, setPage, startRequest } = useServerList([filterBranch, filterType, filterStart, filterEnd]);

  // New sale modal
  const [newOpen, setNewOpen] = useState(false);
  const [listsFailed, setListsFailed] = useState(false);
  const [itemsLoading, setItemsLoading] = useState(false);

  // Detail modal
  const [openedSale, setDetailSale] = useState(null);
  const units = useSaleUnits([openedSale]);
  const detailSale = units(openedSale);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailFailedId, setDetailFailedId] = useState(null);

  // Return dialog (the detail modal closes while it is open)
  const [returnSale, setReturnSale] = useState(null);

  // ── Load reference data ─────────────────────────────────────────────────
  // Branches for all roles (non-admin needs the name). Products and customers
  // are only for the new sale form: they load each time it opens.
  // Separate requests so one failure does not block the others; a failure
  // shows inside the new sale form, with "Try again".
  const loadBranches = useCallback(
    () =>
      getBranches()
        .then((r) => setBranches(r.data.data))
        .catch(() => setListsFailed(true)),
    []
  );

  useEffect(() => {
    loadBranches();
  }, [loadBranches]);

  const loadFormLists = () => {
    const failed = () => setListsFailed(true);
    setListsFailed(false);
    if (!branches.length) loadBranches();
    setItemsLoading(true);
    getItems()
      .then((r) => setItems(r.data.data))
      .catch(failed)
      .finally(() => setItemsLoading(false));
    if (udhaar) {
      api
        .get('/customers')
        .then((r) => setCustomers(r.data.data ?? []))
        .catch(failed);
    }
  };
  const openNewSale = () => {
    setNewOpen(true);
    loadFormLists();
  };

  // ── Fetch sales list ────────────────────────────────────────────────────
  const fetchSales = useCallback(async () => {
    // "To" before "from": the message shows under the date, nothing is asked.
    if (!rangeIsValid(filterStart, filterEnd)) return;
    const isCurrent = startRequest();
    setLoading(true);
    setLoadFailed(false);
    try {
      const params = { page, limit: 20 };
      if (isAdmin && filterBranch) params.branchId = filterBranch;
      if (filterType) params.paymentType = filterType;
      if (filterStart) params.startDate = filterStart;
      if (filterEnd) params.endDate = filterEnd;

      const { data } = await getSales(params);
      if (!isCurrent()) return;
      setSales(data.data);
      setPagination(data.pagination);
    } catch {
      if (!isCurrent()) return;
      // Shown in place of the table, with "Try again"
      setLoadFailed(true);
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [isAdmin, filterBranch, filterType, filterStart, filterEnd, page, startRequest]);

  useEffect(() => {
    fetchSales();
  }, [fetchSales]);

  // ── Create sale ─────────────────────────────────────────────────────────
  // NewSaleForm shows its own errors; here only success.
  const afterCreate = () => {
    toast.success(t('salesPage.recorded'));
    setNewOpen(false);
    setPage(1);
    fetchSales();
  };

  // ── Open detail ─────────────────────────────────────────────────────────
  const openDetail = async (id) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailSale(null);
    setDetailFailedId(null);
    try {
      const { data } = await getSaleById(id);
      setDetailSale(data.data);
    } catch {
      // Shown inside the detail window, with "Try again"
      setDetailFailedId(id);
    } finally {
      setDetailLoading(false);
    }
  };

  const colLabel = (h) => (h === 'credit' ? t('salesPage.leftOnCredit') : t(`salesPage.cols.${h}`));

  // ── Render ──────────────────────────────────────────────────────────────
  return (
    <div>
      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-fg">{t('salesPage.title')}</h1>
          <p className="text-sm text-muted mt-0.5">{t('salesPage.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2.5">
          <Button asChild variant="primary">
            <Link
              to="/pos"
            >
              <svg className="w-4 h-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
              </svg>
              {t('salesPage.openPos')}
            </Link>
          </Button>
          <Button variant="secondary"
            type="button"
            onClick={openNewSale}
          >
            {t('salesPage.manualForm')}
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-start gap-3 mb-5">
        {isAdmin && (
          <BranchFilter
            value={filterBranch}
            onChange={(v) => {
              setFilterBranch(v);
              setPage(1);
            }}
            branches={branches}
          />
        )}
        <NativeSelect
          label={t('filters.type')}
          className="w-36"
          value={filterType}
          onChange={(v) => {
            setFilterType(v);
            setPage(1);
          }}
          options={[
            { value: '', label: t('filters.allTypes') },
            { value: 'cash', label: t('filters.cash') },
            { value: 'credit', label: t('filters.credit') },
          ]}
        />
        <DateRangeFilter
          from={filterStart}
          to={filterEnd}
          onFromChange={(v) => {
            setFilterStart(v);
            setPage(1);
          }}
          onToChange={(v) => {
            setFilterEnd(v);
            setPage(1);
          }}
        />
        {(filterBranch || filterType || filterStart || filterEnd) && (
          <Button variant="secondary" className="mt-7"
            type="button"
            onClick={() => {
              setFilterBranch('');
              setFilterType('');
              setFilterStart('');
              setFilterEnd('');
              setPage(1);
            }}
          >
            {t('filters.clear')}
          </Button>
        )}
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {loadFailed && !loading ? (
          <div className="p-4">
            <FormError message={t('saleForm.loadSalesFailed')} onRetry={fetchSales} />
          </div>
        ) : loading ? (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-border dark:divide-border">
              <thead className="bg-surface dark:bg-surface">
                <tr>
                  {COLS.map((h, i) => (
                    <th
                      key={i}
                      className="px-4 py-3 text-start text-xs font-semibold text-muted whitespace-nowrap dark:text-muted"
                    >
                      {h && colLabel(h)}
                    </th>
                  ))}
                </tr>
              </thead>
              <SkeletonRow cols={8} count={6} />
            </table>
          </div>
        ) : sales.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
            <div className="w-16 h-16 rounded-2xl bg-primary/10 border border-primary/25 text-primary flex items-center justify-center mb-4 shadow-sm">
              <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
              </svg>
            </div>
            <h3 className="text-sm font-bold text-fg mb-1">{t('salesPage.emptyTitle')}</h3>
            <p className="text-xs text-muted max-w-xs leading-relaxed">
              {t('salesPage.emptyBody')}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-border dark:divide-border">
                <thead className="bg-surface dark:bg-surface">
                  <tr>
                    {COLS.map((h, i) => (
                      <th
                        key={i}
                        className="px-4 py-3 text-start text-xs font-semibold text-muted whitespace-nowrap dark:text-muted"
                      >
                        {h && colLabel(h)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="bg-surface-raised divide-y divide-border dark:bg-surface-raised dark:divide-border">
                  {sales.map((sale) => (
                    <tr key={sale._id} className="hover:bg-fg/5 transition-colors dark:hover:bg-fg/5">
                      <td className="px-4 py-3 text-xs text-muted whitespace-nowrap dark:text-muted">
                        <bdi dir="ltr">{formatDate(sale.createdAt)}</bdi>
                      </td>
                      <td className="px-4 py-3 text-sm text-fg dark:text-muted">
                        {sale.customerId?.name ?? <span className="text-muted">—</span>}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex flex-wrap items-center gap-1">
                          <PaymentBadge type={sale.paymentType} account={sale.moneyAccountId} />
                          <ReturnBadge sale={sale} />
                        </span>
                      </td>
                      <td className="px-4 py-3 text-sm font-semibold text-fg dark:text-fg">
                        <bdi dir="ltr">{fmtCurr(sale.totalAmount)}</bdi>
                      </td>
                      <td className="px-4 py-3 text-sm text-muted dark:text-muted"><bdi dir="ltr">{fmtCurr(sale.amountPaid)}</bdi></td>
                      <td className="px-4 py-3 text-sm">
                        {leftOnCredit(sale) > 0 ? (
                          <span className="font-medium text-warning">
                            <bdi dir="ltr">{fmtCurr(leftOnCredit(sale))}</bdi>
                            {udhaar && ledgerIdOf(sale) && (
                              <Link
                                to={`/customers/${ledgerIdOf(sale)}/ledger`}
                                className="ms-2 text-xs font-medium text-primary underline"
                              >
                                {t('salesPage.customerLedger')}
                              </Link>
                            )}
                          </span>
                        ) : (
                          <span className="text-success">{fmtCurr(0)}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-muted whitespace-nowrap dark:text-muted">
                        {sale.createdBy
                          ? `${sale.createdBy.firstName} ${sale.createdBy.lastName}`
                          : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <Button variant="secondary"
                          onClick={() => openDetail(sale._id)}
                        >
                          {t('salesPage.view')}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination pagination={pagination} onPageChange={setPage} />
          </>
        )}
      </div>

      {/* New sale modal — wider to fit line items */}
      <Modal
        isOpen={newOpen}
        onClose={() => setNewOpen(false)}
        title={t('salesPage.newTitle')}
        maxWidth="max-w-3xl"
      >
        <NewSaleForm
          showCredit={udhaar}
          showDiscount={hasFeature(user, 'discounts')}
          branches={branches}
          items={items}
          customers={customers}
          isAdmin={isAdmin}
          allowedBranchId={user?.branchId}
          listsFailed={listsFailed}
          listsLoading={itemsLoading && !items.length}
          onRetryLists={loadFormLists}
          onSave={createSale}
          onSaved={afterCreate}
          onRefresh={fetchSales}
          onCancel={() => setNewOpen(false)}
        />
      </Modal>

      {/* Detail modal */}
      <Modal
        isOpen={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={t('salesPage.detailsTitle')}
        maxWidth="max-w-2xl"
      >
        {detailLoading ? (
          <div className="flex justify-center py-8">
            <Spinner size="lg" className="text-primary" />
          </div>
        ) : detailFailedId ? (
          <FormError
            message={t('saleForm.loadDetailFailed')}
            onRetry={() => openDetail(detailFailedId)}
          />
        ) : (
          <SaleDetail
            showLedger={udhaar}
            sale={detailSale}
            businessName={businessName}
            branchName={branches.find((b) => b._id === (detailSale?.branchId?._id ?? detailSale?.branchId))?.name ?? ''}
            onClose={() => setDetailOpen(false)}
            onReturn={() => {
              setReturnSale(detailSale);
              setDetailOpen(false);
            }}
          />
        )}
      </Modal>

      <ReturnDialog
        sale={returnSale}
        open={Boolean(returnSale)}
        onOpenChange={(o) => {
          if (o) return;
          const id = returnSale?._id;
          setReturnSale(null);
          if (id) openDetail(id);
        }}
        onDone={() => fetchSales()}
        onRefresh={fetchSales}
      />
    </div>
  );
}
