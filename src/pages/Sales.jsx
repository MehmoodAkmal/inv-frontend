import CustomSelect from '../components/ui/CustomSelect';
import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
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
import { FormError } from '../design-system';

// ── Badges ────────────────────────────────────────────────────────────────
function PaymentBadge({ type }) {
  return type === 'cash' ? (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
      Cash
    </span>
  ) : (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-violet-100 text-violet-800">
      Credit
    </span>
  );
}

// ── Pagination ────────────────────────────────────────────────────────────
function Pagination({ pagination, onPageChange }) {
  if (!pagination || pagination.totalPages <= 1) return null;
  const { page, totalPages, total } = pagination;
  return (
    <div className="flex items-center justify-between px-5 py-3 border-t border-gray-100 text-sm text-gray-600 dark:text-muted dark:border-border">
      <span>
        Page {page} of {totalPages} · {total} total
      </span>
      <div className="flex gap-2">
        <button
          className="btn-secondary py-1 px-3 text-xs"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </button>
        <button
          className="btn-secondary py-1 px-3 text-xs"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}

// ── Sale detail modal ─────────────────────────────────────────────────────
function SaleDetail({ sale, onClose, onReturn }) {
  const { fmtCurr, currencySymbol } = useCurrency();
  if (!sale) return null;
  return (
    <div className="space-y-4">
      {/* Header info */}
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <p className="text-gray-500 dark:text-muted">Date</p>
          <p className="font-medium">{new Date(sale.createdAt).toLocaleString()}</p>
        </div>
        <div>
          <p className="text-gray-500 dark:text-muted">Payment type</p>
          <PaymentBadge type={sale.paymentType} />
        </div>
        <div>
          <p className="text-gray-500 dark:text-muted">Customer</p>
          <p className="font-medium">{sale.customerId?.name ?? '—'}</p>
          {sale.customerId?.phone && (
            <p className="text-gray-400 text-xs">{sale.customerId.phone}</p>
          )}
        </div>
        <div>
          <p className="text-gray-500 dark:text-muted">Recorded by</p>
          <p className="font-medium">
            {sale.createdBy ? `${sale.createdBy.firstName} ${sale.createdBy.lastName}` : '—'}
          </p>
        </div>
        {sale.note && (
          <div className="col-span-2">
            <p className="text-gray-500 dark:text-muted">Note</p>
            <p className="font-medium">{sale.note}</p>
          </div>
        )}
      </div>

      {/* Line items table */}
      <div>
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2 dark:text-muted">Items</p>
        <div className="border border-gray-200 rounded-lg overflow-hidden dark:border-border">
          <table className="min-w-full divide-y divide-gray-200 text-sm dark:divide-border">
            <thead className="bg-gray-50 dark:bg-surface">
              <tr>
                {['Item', 'Qty', 'Unit Price', 'Cost at Sale', 'Line Total'].map((h) => (
                  <th
                    key={h}
                    className="px-3 py-2 text-left text-xs font-semibold text-gray-500 uppercase dark:text-muted"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-100 dark:bg-surface-raised dark:divide-border">
              {(sale.items ?? []).map((line, i) => (
                <tr key={i} className="border-b border-gray-50 last:border-0 dark:border-border">
                  <td className="px-3 py-2 text-gray-900 dark:text-fg">
                    <div className="font-medium">{line.itemName}</div>
                    {line.batchAllocations && line.batchAllocations.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {line.batchAllocations.map((b, bi) => (
                          <span
                            key={bi}
                            className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800"
                            title={`Batch ${b.batchNumber}: ${b.quantity} units @ ${currencySymbol} ${b.costPrice}`}
                          >
                            {b.batchNumber || 'Batch'}: {b.quantity} × {currencySymbol} {b.costPrice}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2 text-gray-600 dark:text-muted">{line.quantity}</td>
                  <td className="px-3 py-2 text-gray-600 dark:text-muted">{fmtCurr(line.sellingPrice)}</td>
                  <td className="px-3 py-2 text-gray-500 font-mono text-xs dark:text-muted">
                    {fmtCurr(line.costPriceAtSale)}
                    {line.batchAllocations && line.batchAllocations.length > 1 && (
                      <span className="block text-[10px] text-gray-400 font-sans">(FIFO avg)</span>
                    )}
                  </td>
                  <td className="px-3 py-2 font-medium text-gray-900 dark:text-fg">{fmtCurr(line.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Totals summary */}
      <div className="bg-gray-50 rounded-lg p-3 space-y-1 text-sm dark:bg-surface">
        <div className="flex justify-between text-gray-600 dark:text-muted">
          <span>Subtotal</span>
          <span>{fmtCurr(sale.subtotal)}</span>
        </div>
        {sale.discount > 0 && (
          <div className="flex justify-between text-gray-600 dark:text-muted">
            <span>Discount</span>
            <span>− {fmtCurr(sale.discount)}</span>
          </div>
        )}
        <div className="flex justify-between font-semibold text-gray-900 border-t border-gray-200 pt-1 dark:text-fg dark:border-border">
          <span>Total</span>
          <span>{fmtCurr(sale.totalAmount)}</span>
        </div>
        <div className="flex justify-between text-gray-600 dark:text-muted">
          <span>Amount paid</span>
          <span>{fmtCurr(sale.amountPaid)}</span>
        </div>
        {sale.balanceDue > 0 && (
          <div className="flex justify-between font-semibold text-amber-700">
            <span>Balance due</span>
            <span>{fmtCurr(sale.balanceDue)}</span>
          </div>
        )}
      </div>

      <SaleReturns sale={sale} onReturn={onReturn} />

      <div className="flex justify-end pt-2">
        <button className="btn-secondary" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

// ── Main Sales page ───────────────────────────────────────────────────────
export default function Sales() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { fmtCurr } = useCurrency();
  const isAdmin = user?.role === 'admin';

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
  const [page, setPage] = useState(1);

  // New sale modal
  const [newOpen, setNewOpen] = useState(false);
  const [listsFailed, setListsFailed] = useState(false);

  // Detail modal
  const [detailSale, setDetailSale] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailFailedId, setDetailFailedId] = useState(null);

  // Return dialog (the detail modal closes while it is open)
  const [returnSale, setReturnSale] = useState(null);

  // ── Load reference data ─────────────────────────────────────────────────
  // Separate requests so one failure does not block the others; a failure
  // shows inside the new sale form, with "Try again".
  const loadLists = useCallback(() => {
    const failed = () => setListsFailed(true);
    // Branches for all roles (non-admin needs the name)
    getBranches()
      .then((r) => setBranches(r.data.data))
      .catch(failed);
    getItems()
      .then((r) => setItems(r.data.data))
      .catch(failed);
    api
      .get('/customers')
      .then((r) => setCustomers(r.data.data ?? []))
      .catch(failed);
  }, []);

  useEffect(() => {
    loadLists();
  }, [loadLists]);

  // ── Fetch sales list ────────────────────────────────────────────────────
  const fetchSales = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const params = { page, limit: 20 };
      if (isAdmin && filterBranch) params.branchId = filterBranch;
      if (filterType) params.paymentType = filterType;
      if (filterStart) params.startDate = filterStart;
      if (filterEnd) params.endDate = filterEnd;

      const { data } = await getSales(params);
      setSales(data.data);
      setPagination(data.pagination);
    } catch {
      // Shown in place of the table, with "Try again"
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [isAdmin, filterBranch, filterType, filterStart, filterEnd, page]);

  useEffect(() => {
    fetchSales();
  }, [fetchSales]);

  // ── Create sale ─────────────────────────────────────────────────────────
  // NewSaleForm shows its own errors; here only success.
  const afterCreate = () => {
    toast.success('Sale recorded');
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

  // ── Render ──────────────────────────────────────────────────────────────
  return (
    <div>
      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Sales</h1>
          <p className="text-sm text-gray-500 dark:text-neutral-400 mt-0.5">Record and review cash and credit sales</p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link
            to="/pos"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-800 hover:bg-brand-700 dark:bg-brand-700 dark:hover:bg-brand-600 text-white text-sm font-bold shadow-sm hover:shadow-md transition-all active:scale-95"
          >
            <svg className="w-4 h-4 text-brand-accent" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
            </svg>
            Open POS Register
          </Link>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 text-sm font-semibold shadow-xs transition-colors"
            onClick={() => setNewOpen(true)}
          >
            <svg className="w-4 h-4 text-neutral-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            Manual Form
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-end gap-3 mb-5">
        {isAdmin && (
          <div className="w-48">
            <label className="label text-xs">Branch</label>
            <CustomSelect
              value={filterBranch}
              onChange={(e) => {
                setFilterBranch(e.target.value);
                setPage(1);
              }}
              className="w-full text-sm"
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
        <div className="w-36">
          <label className="label text-xs">Type</label>
          <CustomSelect
            value={filterType}
            onChange={(e) => {
              setFilterType(e.target.value);
              setPage(1);
            }}
            className="w-full text-sm"
          >
            <option value="">All types</option>
            <option value="cash">Cash</option>
            <option value="credit">Credit</option>
          </CustomSelect>
        </div>
        <div className="w-40">
          <label className="label text-xs">From</label>
          <input
            type="date"
            value={filterStart}
            onChange={(e) => {
              setFilterStart(e.target.value);
              setPage(1);
            }}
            className="input-field h-10 text-sm"
          />
        </div>
        <div className="w-40">
          <label className="label text-xs">To</label>
          <input
            type="date"
            value={filterEnd}
            onChange={(e) => {
              setFilterEnd(e.target.value);
              setPage(1);
            }}
            className="input-field h-10 text-sm"
          />
        </div>
        {(filterBranch || filterType || filterStart || filterEnd) && (
          <button
            type="button"
            className="btn-secondary h-10 text-sm px-4"
            onClick={() => {
              setFilterBranch('');
              setFilterType('');
              setFilterStart('');
              setFilterEnd('');
              setPage(1);
            }}
          >
            Clear
          </button>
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
            <table className="min-w-full divide-y divide-gray-200 dark:divide-border">
              <thead className="bg-gray-50 dark:bg-surface">
                <tr>
                  {['Date', 'Customer', 'Type', 'Total', 'Paid', 'Balance Due', 'By', ''].map(
                    (h) => (
                      <th
                        key={h}
                        className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap dark:text-muted"
                      >
                        {h}
                      </th>
                    )
                  )}
                </tr>
              </thead>
              <SkeletonRow cols={8} count={6} />
            </table>
          </div>
        ) : sales.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
            <div className="w-16 h-16 rounded-2xl bg-brand-50 dark:bg-brand-950/40 border border-brand-200/60 dark:border-brand-800/50 text-brand-700 dark:text-brand-accent flex items-center justify-center mb-4 shadow-sm">
              <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
              </svg>
            </div>
            <h3 className="text-sm font-bold text-neutral-800 dark:text-neutral-200 mb-1">No sales recorded yet</h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-xs leading-relaxed">
              No transactions match your current filter. Try a different date range or click "New Sale" to record your first transaction.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 dark:divide-border">
                <thead className="bg-gray-50 dark:bg-surface">
                  <tr>
                    {['Date', 'Customer', 'Type', 'Total', 'Paid', 'Balance Due', 'By', ''].map(
                      (h) => (
                        <th
                          key={h}
                          className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap dark:text-muted"
                        >
                          {h}
                        </th>
                      )
                    )}
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-100 dark:bg-surface-raised dark:divide-border">
                  {sales.map((sale) => (
                    <tr key={sale._id} className="hover:bg-gray-50 transition-colors dark:hover:bg-fg/5">
                      <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap dark:text-muted">
                        {new Date(sale.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700 dark:text-muted">
                        {sale.customerId?.name ?? <span className="text-gray-400">—</span>}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex flex-wrap items-center gap-1">
                          <PaymentBadge type={sale.paymentType} />
                          <ReturnBadge sale={sale} />
                        </span>
                      </td>
                      <td className="px-4 py-3 text-sm font-semibold text-gray-900 dark:text-fg">
                        {fmtCurr(sale.totalAmount)}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-600 dark:text-muted">{fmtCurr(sale.amountPaid)}</td>
                      <td className="px-4 py-3 text-sm">
                        {sale.balanceDue > 0 ? (
                          <span className="font-medium text-amber-700">{fmtCurr(sale.balanceDue)}</span>
                        ) : (
                          <span className="text-green-600">{fmtCurr(0)}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-500 whitespace-nowrap dark:text-muted">
                        {sale.createdBy
                          ? `${sale.createdBy.firstName} ${sale.createdBy.lastName}`
                          : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          className="btn-secondary py-1 px-3 text-xs"
                          onClick={() => openDetail(sale._id)}
                        >
                          View
                        </button>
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
        title="Record new sale"
        maxWidth="max-w-3xl"
      >
        <div className="max-h-[75vh] overflow-y-auto pr-1">
          <NewSaleForm
            branches={branches}
            items={items}
            customers={customers}
            isAdmin={isAdmin}
            allowedBranchId={user?.branchId}
            listsFailed={listsFailed}
            onRetryLists={() => {
              setListsFailed(false);
              loadLists();
            }}
            onSave={createSale}
            onSaved={afterCreate}
            onCancel={() => setNewOpen(false)}
          />
        </div>
      </Modal>

      {/* Detail modal */}
      <Modal
        isOpen={detailOpen}
        onClose={() => setDetailOpen(false)}
        title="Sale details"
        maxWidth="max-w-2xl"
      >
        {detailLoading ? (
          <div className="flex justify-center py-8">
            <Spinner size="lg" className="text-primary-600" />
          </div>
        ) : detailFailedId ? (
          <FormError
            message={t('saleForm.loadDetailFailed')}
            onRetry={() => openDetail(detailFailedId)}
          />
        ) : (
          <SaleDetail
            sale={detailSale}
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
      />
    </div>
  );
}
