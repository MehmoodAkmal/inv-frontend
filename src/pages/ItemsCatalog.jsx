import { useState, useEffect, useCallback, useContext } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { useCanSeeCost } from '../utils/useCanSeeCost';
import { noPrice } from '../utils/openPrice';
import { useCurrency } from '../utils/currency';
import { useTranslation } from 'react-i18next';
import { getItems, deactivateItem, updateItem } from '../services/itemService';
import { getCategories, createCategories } from '../services/categoryService';
import { formatCategoryName } from '../utils/formatters';

import {
  StatCard,
  DataTable,
  DashboardLayout,
  Modal,
  ConfirmDialog,
  SkeletonRow,
  SkeletonCard,
  Pagination,
} from '../components/ui';
import { Badge, Button, FormError, RowActions, SearchInput } from '../design-system';
import ProductFormDialog from './stock/products/ProductFormDialog';
import RepackDialog from './stock/repack/RepackDialog';
import { canRepack } from './stock/repack/repackRules';
import { catalogTotals } from './stock/products/catalogTotals';
import { useServerList } from '../utils/useServerList';
import { messageText, parseServerError, useFocusOnError, useFormInUrl } from '../forms';
import { useBranchSelection } from '../navigation/branchSelection';
import RatesLink from './rates/RatesLink';
import { refreshAfterRates } from './rates/rateQueries';
import CategoryForm from './categories/CategoryForm';

// ── Helpers ─────────────────────────────────────────────────────────────────
const fmt = (n) =>
  Number(n ?? 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

// A count of things: a whole number (12, not 12.00)
const fmtInt = (n) => Math.round(Number(n) || 0).toLocaleString();

// Margin as the reports work it out: (sell - cost) / sell, as a percent of the selling price
const calcMargin = (item) => {
  if (noPrice(item)) return { value: '—', raw: 0 };
  const { costPrice: cost, sellingPrice: sell } = item;
  const c = Math.round((Number(cost) || 0) * 100) / 100; // as shown and as the below-cost rule counts
  const s = Number(sell) || 0;
  if (s > 0) {
    const m = ((s - c) / s) * 100;
    return {
      value: `${m >= 0 ? '+' : ''}${m.toFixed(1)}%`,
      raw: m,
    };
  }
  return { value: '0.0%', raw: 0 };
};

export default function ItemsCatalog() {
  const { user, permissions } = useAuth();
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  // Cost price and margin are only for people who may see what the shop paid
  const canSeeCost = useCanSeeCost();
  const unitName = (u) => t(`setup.units.${u || 'piece'}`, { defaultValue: u || 'piece' });
  const isAdmin = ['admin', 'superAdmin'].includes(user?.role);
  const isOwner = user?.role === 'admin';
  const canCreate = isAdmin || Boolean(permissions?.items?.create);
  const canEdit = isAdmin || Boolean(permissions?.items?.edit);
  const canDeactivate = isAdmin || Boolean(permissions?.items?.deactivate);
  const canCreateCategory = isAdmin || Boolean(permissions?.categories?.create);

  // State
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState(null);
  const [totals, setTotals] = useState(null);

  // Filters & Views
  const [selectedCategory, setSelectedCategory] = useState('all'); // 'all' | categoryId
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'table'
  // The server searches and filters; what it sends is shown as it is
  const { text, setText, search, page, setPage, startRequest } = useServerList([selectedCategory]);

  // Product dialog: adding is in the address (?new=1), editing is not.
  // It waits for the branch list, which decides how "Stock you have now" starts.
  const [adding, setAdding] = useFormInUrl('new', canCreate);
  const { branchesStatus } = useBranchSelection();
  const addOpen = Boolean(adding) && branchesStatus !== 'loading';
  const [editing, setEditing] = useState({ open: false, item: null });

  // "Sell this loose": the product being moved
  const [repacking, setRepacking] = useState(null);

  // Add Category Modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  // Delete / Deactivate Item Dialog
  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [deactivateTarget, setDeactivateTarget] = useState(null);
  const [deactivating, setDeactivating] = useState(false);
  const [actionError, setActionError] = useState(null);
  const { formErrorRef, focusError } = useFocusOnError();
  const qc = useContext(QueryClientContext);

  // ── 1. Fetch Categories ───────────────────────────────────────────────────
  const fetchCategoriesData = useCallback(async () => {
    try {
      const res = await getCategories();
      if (res.data?.success) {
        setCategories(res.data.data || []);
      }
    } catch (err) {
      console.error('getCategories error:', err);
    }
  }, []);

  // ── 2. Fetch Items ────────────────────────────────────────────────────────
  const fetchItemsData = useCallback(async () => {
    const isCurrent = startRequest();
    setLoading(true);
    setLoadFailed(false);
    try {
      const params = { includeInactive: false, page, limit: 20 };
      if (selectedCategory !== 'all') {
        params.categoryId = selectedCategory;
      }
      if (search) {
        params.search = search;
      }

      const res = await getItems(params);
      if (!isCurrent()) return;
      if (res.data?.success) {
        setItems(res.data.data || []);
        setPagination(res.data.pagination || null);
        setTotals(catalogTotals(res.data, { categoryChosen: selectedCategory !== 'all' }));
      }
    } catch (err) {
      if (!isCurrent()) return;
      console.error('getItems error:', err);
      setLoadFailed(true); // shown in place of the list, with "Try again"
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [selectedCategory, search, page, startRequest]);

  useEffect(() => {
    fetchCategoriesData();
  }, [fetchCategoriesData]);

  useEffect(() => {
    fetchItemsData();
  }, [fetchItemsData]);

  // ── 3. The cards: everything that matches, not only this page ────────────
  const margin = totals?.avgMargin ?? null;
  const marginText = margin === null ? '—' : `${margin >= 0 ? '+' : ''}${margin.toFixed(1)}%`;
  const filtered = Boolean(search) || selectedCategory !== 'all';

  // ── 6. Add / Edit Product (design-system dialog) ──────────────────────────
  const openCreateModal = () => {
    setEditing({ open: false, item: null });
    setAdding('1');
  };

  const openEditModal = (item, e) => {
    e?.stopPropagation();
    setEditing({ open: true, item });
  };

  // ── 8. Deactivate Item Handlers ───────────────────────────────────────────
  const openDeactivateDialog = (item, e) => {
    e?.stopPropagation();
    setDeactivateTarget(item);
    setDeactivateOpen(true);
  };

  // The ⋮ menu for a product row or card (hidden items follow the permission gates)
  const itemActions = (item) => [
    {
      id: 'edit',
      label: t('rowActions.product.edit'),
      icon: 'edit',
      hidden: !canEdit,
      onSelect: () => openEditModal(item),
    },
    {
      id: 'dailyRate',
      label: t(item.dailyRate ? 'rowActions.product.dailyOff' : 'rowActions.product.dailyOn'),
      icon: item.dailyRate ? 'lock' : 'reactivate',
      hidden: !isOwner,
      onSelect: () => togglePriceType(item, 'dailyRate'),
    },
    {
      id: 'openPrice',
      label: t(item.openPrice ? 'rowActions.product.dailyOff' : 'rowActions.product.openOn'),
      icon: item.openPrice ? 'lock' : 'reactivate',
      hidden: !isOwner,
      onSelect: () => togglePriceType(item, 'openPrice'),
    },
    {
      id: 'repack',
      label: t('rowActions.product.repack'),
      icon: 'open',
      hidden: !isOwner || !canRepack(item),
      onSelect: () => setRepacking(item),
    },
    {
      id: 'archive',
      label: t('rowActions.product.archive'),
      icon: 'archive',
      danger: true,
      hidden: !canDeactivate,
      onSelect: () => openDeactivateDialog(item),
    },
  ];

  // The row changes in place: a shop may mark many products one after the other
  const togglePriceType = async (item, type) => {
    const on = !item[type];
    setActionError(null);
    try {
      const res = await updateItem(item._id, { [type]: on });
      const saved = res.data?.data;
      // One type at a time: the server drops the other type and its fields
      const change = { dailyRate: false, openPrice: false, minPrice: undefined, [type]: on };
      setItems((list) => list.map((i) => (i._id === item._id ? { ...i, ...change, rateDay: saved?.rateDay ?? i.rateDay } : i)));
      const done = !on ? 'dailyOffDone' : type === 'dailyRate' ? 'dailyOnDone' : 'openOnDone';
      toast.success(t(`catalog.${done}`, { name: item.name }));
      refreshAfterRates(qc);
    } catch (err) {
      const { fieldErrors, formError } = parseServerError(err, { fieldNames: ['sellingPrice', type] });
      const reason = messageText(t, fieldErrors.sellingPrice ?? fieldErrors[type] ?? formError);
      setActionError(`${item.name}: ${reason}`);
      focusError();
    }
  };

  const handleDeactivateConfirm = async () => {
    if (!deactivateTarget) return;
    setDeactivating(true);
    setActionError(null);
    try {
      const res = await deactivateItem(deactivateTarget._id);
      if (res.data?.success) {
        toast.success(t('catalog.archived', { name: deactivateTarget.name }));
        setDeactivateOpen(false);
        setDeactivateTarget(null);
        fetchItemsData();
        qc?.invalidateQueries({ queryKey: ['rates'] });
      } else {
        setDeactivateOpen(false);
        setActionError(res.data?.message || t('catalog.archiveFailed'));
      }
    } catch (err) {
      console.error('deactivateItem error:', err);
      setDeactivateOpen(false);
      setActionError(err.response?.data?.message || t('catalog.archiveFailed'));
    } finally {
      setDeactivating(false);
    }
  };

  // ── 9. Add Category Handlers ──────────────────────────────────────────────
  // Errors stay in the form (CategoryForm); only success is a toast.
  const afterCategoriesCreated = async ({ created, skipped }) => {
    if (created.length) {
      toast.success(
        created.length === 1
          ? t('catalog.categoryAdded', { name: created[0].name })
          : t('categoryForm.result.created', { count: created.length })
      );
      await fetchCategoriesData();
      // Auto-select the first new category
      if (created[0]?._id) setSelectedCategory(created[0]._id);
    }
    // Skipped names stay listed in the dialog until it is closed
    if (!skipped.length) setCatModalOpen(false);
  };

  // ── 10. Table Columns ─────────────────────────────────────────────────────
  const allColumns = [
    {
      key: 'name',
      label: t('catalog.cols.name'),
      sortable: true,
      render: (val, row) => (
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold text-xs shrink-0 border border-primary/25">
            {val.charAt(0).toUpperCase()}
          </div>
          <div>
            <span className="text-xs font-bold text-fg block">
              {val}
            </span>
            {row.dailyRate && <Badge variant="info">{t('catalog.dailyBadge')}</Badge>}
            {row.openPrice && <Badge variant="info">{t('catalog.openBadge')}</Badge>}
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="money text-[10px] text-muted">
                {row.sku ? row.sku : t('catalog.noSku')}
              </span>
              {row.barcode && (
                <span className="money text-[9px] px-1 py-0.2 rounded bg-fg/5 text-muted">
                  🏷️ {row.barcode}
                </span>
              )}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: 'categoryId',
      label: t('catalog.cols.category'),
      render: (val) => {
        const catName = formatCategoryName(val?.name || categories.find((c) => c._id === val)?.name || t('catalog.general'));
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium capitalize bg-fg/5 text-fg border border-border">
            {catName}
          </span>
        );
      },
    },
    {
      key: 'unit',
      label: t('catalog.cols.unit'),
      align: 'center',
      render: (val) => (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-primary/10 text-primary">
          {unitName(val)}
        </span>
      ),
    },
    {
      key: 'costPrice',
      label: t('catalog.cols.cost'),
      type: 'currency',
      align: 'right',
      sortable: true,
      render: (val) => (
        <span className="money text-xs text-muted">
          {fmtCurr(val)}
        </span>
      ),
    },
    {
      key: 'sellingPrice',
      label: t('catalog.cols.price'),
      type: 'currency',
      align: 'right',
      sortable: true,
      render: (val, row) => (
        <span className="money text-xs font-bold text-fg">
          {noPrice(row) ? t('catalog.noPrice') : fmtCurr(val)}
        </span>
      ),
    },
    {
      key: 'margin',
      label: t('catalog.cols.margin'),
      type: 'number',
      align: 'right',
      render: (_, row) => {
        const margin = calcMargin(row);
        return (
          <span
            className={`money text-xs font-bold ${
              margin.raw > 0
                ? 'text-success'
                : margin.raw < 0
                ? 'text-danger'
                : 'text-muted'
            }`}
          >
            <bdi dir="ltr">{margin.value}</bdi>
          </span>
        );
      },
    },
    {
      key: 'reorderLevel',
      label: t('catalog.cols.reorder'),
      type: 'number',
      align: 'right',
      sortable: true,
      render: (val, row) => (
        <span className="money text-xs text-muted">
          <bdi dir="ltr">{fmt(val)}</bdi> {unitName(row.unit)}
        </span>
      ),
    },
    {
      key: 'actions',
      label: t('catalog.cols.actions'),
      render: (_, row) => (
        <div className="-my-2.5 flex justify-end">
          <RowActions name={row.name} actions={itemActions(row)} />
        </div>
      ),
    },
  ];
  const columns = canSeeCost ? allColumns : allColumns.filter((c) => c.key !== 'costPrice' && c.key !== 'margin');

  return (
    <DashboardLayout>
      <div className="space-y-6">
        {/* ── Page Header ────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-border">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-fg">
                {t('catalog.title')}
              </h1>
              <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-primary/10 text-primary border border-primary/25">
                {t('catalog.badge')}
              </span>
            </div>
            <p className="text-xs text-muted mt-1">
              {t('catalog.subtitle')}
            </p>
          </div>

          {/* Action Buttons: Visible if permitted */}
          {(canCreate || canCreateCategory) && (
            <div className="flex flex-wrap items-center gap-2.5">
              <RatesLink />
              {canCreateCategory && (
                <Button variant="secondary"
                  type="button"
                  onClick={() => setCatModalOpen(true)}
                >
                  <span>{t('catalog.addCategory')}</span>
                </Button>
              )}

              {canCreate && (
                <Button onClick={openCreateModal}>
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2} aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                  </svg>
                  {t('productForm.add')}
                </Button>
              )}
            </div>
          )}
        </div>

        {actionError && <FormError ref={formErrorRef} message={actionError} />}

        {/* ── Summary StatCards (they stay while a search loads) ─────────── */}
        {loadFailed ? null : !totals ? (
          <SkeletonCard count={3} className="grid grid-cols-1 sm:grid-cols-3 gap-4" />
        ) : (
          <div className={`grid grid-cols-1 gap-4 ${canSeeCost ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`} data-testid="catalog-totals">
          <StatCard
            label={t('catalog.statTotal')}
            value={fmtInt(totals.count)}
            accentColor="brand"
            icon={
              <svg className="w-5 h-5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10" />
              </svg>
            }
            secondaryStats={[
              {
                label: t('catalog.statCategories'),
                value: categories.length,
              },
              {
                label: t('catalog.statFilter'),
                value: selectedCategory === 'all' ? t('catalog.filterAll') : t('catalog.filterSome'),
              },
            ]}
          />

          {canSeeCost && (
          <StatCard
            label={t('catalog.statMargin')}
            value={<bdi dir="ltr">{marginText}</bdi>}
            accentColor={margin > 0 ? 'success' : margin < 0 ? 'danger' : 'neutral'}
            icon={
              <svg className="w-5 h-5 text-success" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
              </svg>
            }
            secondaryStats={[
              {
                label: t('catalog.statMarginHow'),
                value: t('catalog.statMarginCalc'),
              },
              ...(totals.marginPageOnly
                ? [{ label: t('expensesPage.stats.covers'), value: t('filters.thisPageOnly') }]
                : []),
            ]}
          />
          )}

          <StatCard
            label={t('catalog.statBreakdown')}
            value={t('catalog.breakdownValue', { count: categories.length })}
            accentColor="neutral"
            icon={
              <svg className="w-5 h-5 text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
              </svg>
            }
            secondaryStats={[
              {
                label: t('catalog.statAccess'),
                value: canCreate ? (canEdit ? t('catalog.accessFull') : t('catalog.accessCreate')) : t('catalog.accessRead'),
              },
            ]}
          />
          {filtered && <p className="text-caption text-muted sm:col-span-full">{t('filters.totalsForFilters')}</p>}
        </div>
        )}

        {/* ── Category Filter Horizontal Pill Tabs ────────────────────── */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`min-h-11 px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 border ${
              selectedCategory === 'all'
                ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                : 'bg-surface-raised text-muted hover:bg-fg/5 border-border'
            }`}
          >
            <span>{t('catalog.tabAll')}</span>
            {Number.isFinite(totals?.allCount) && (
              <span className={`px-1.5 py-0.2 text-[10px] rounded-full money ${
                selectedCategory === 'all'
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-fg/5 text-muted'
              }`}>
                {fmtInt(totals.allCount)}
              </span>
            )}
          </button>

          {categories
            .filter((c) => c.isActive)
            .map((cat) => {
              const count = totals?.byCategory?.get(String(cat._id)) ?? 0;
              const isSelected = selectedCategory === cat._id;
              return (
                <button
                  key={cat._id}
                  type="button"
                  onClick={() => setSelectedCategory(cat._id)}
                  className={`min-h-11 px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 border ${
                    isSelected
                      ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                      : 'bg-surface-raised text-muted hover:bg-fg/5 border-border'
                  }`}
                >
                  <span className="capitalize">{formatCategoryName(cat.name)}</span>
                  {count > 0 && (
                    <span className={`px-1.5 py-0.2 text-[10px] rounded-full money ${
                      isSelected
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-fg/5 text-muted'
                    }`}>
                      {fmtInt(count)}
                    </span>
                  )}
                </button>
              );
            })}
        </div>

        {/* ── Search & View Mode Switcher Toolbar ─────────────────────── */}
        <div className="bg-surface-raised border border-border rounded-card p-3 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="flex-1 max-w-md">
            <SearchInput
              label={t('filters.searchItems')}
              placeholder={t('filters.productPlaceholder')}
              value={text}
              onChange={setText}
            />
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3">
            <span className="text-xs text-muted money">
              {loading || loadFailed || !totals ? '' : t('catalog.count', { count: totals.count })}
            </span>

            {/* View Mode Toggle */}
            <div className="flex items-center bg-fg/5 p-0.5 rounded-md text-xs">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`flex min-h-11 items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-surface-raised text-fg shadow-sm'
                    : 'text-muted hover:text-fg'
                }`}
                title={t('catalog.gridTitle')}
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                </svg>
                <span>{t('catalog.viewGrid')}</span>
              </button>

              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`flex min-h-11 items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors ${
                  viewMode === 'table'
                    ? 'bg-surface-raised text-fg shadow-sm'
                    : 'text-muted hover:text-fg'
                }`}
                title={t('catalog.tableTitle')}
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 10h16M4 14h16M4 18h16" />
                </svg>
                <span>{t('catalog.viewTable')}</span>
              </button>
            </div>
          </div>
        </div>

        {/* ── Content View: Grid or Table ─────────────────────────────── */}
        {loading ? (
          viewMode === 'grid' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 animate-pulse">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div key={idx} className="bg-surface-raised border border-border rounded-card p-4 shadow-card">
                  <div className="flex justify-between mb-3">
                    <div className="h-4 bg-fg/10 rounded w-16" />
                    <div className="w-5 h-5 bg-fg/5 rounded" />
                  </div>
                  <div className="h-5 bg-fg/10 rounded w-3/4 mb-2" />
                  <div className="h-3 bg-fg/5 rounded w-20 mb-4" />
                  <div className="h-12 bg-surface rounded mb-3" />
                  <div className="h-6 bg-fg/5 rounded w-24" />
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-surface-raised border border-border rounded-card p-6 shadow-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-border">
                  <thead className="bg-surface">
                    <tr>
                      {[t('catalog.cols.name'), t('catalog.cols.category'), t('catalog.cols.unit'), t('catalog.cols.cost'), t('catalog.cols.price'), t('catalog.cols.margin'), t('catalog.cols.actions')].map((h) => (
                        <th key={h} className="px-4 py-3 text-start text-xs font-semibold text-muted">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <SkeletonRow cols={7} count={8} />
                </table>
              </div>
            </div>
          )
        ) : loadFailed ? (
          <FormError message={t('catalog.loadItemsFailed')} onRetry={fetchItemsData} />
        ) : items.length === 0 ? (
          <div className="bg-surface-raised border border-border rounded-card p-12 text-center shadow-card">
            <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto mb-3">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10" />
              </svg>
            </div>
            <h4 className="text-sm font-semibold text-fg">{t('catalog.emptyTitle')}</h4>
            <p className="text-xs text-muted mt-1 max-w-sm mx-auto">
              {search
                ? t('catalog.emptySearch', { q: search })
                : selectedCategory !== 'all'
                ? t('catalog.emptyCategory')
                : t('catalog.emptyAll')}
            </p>
            {canCreate && (
              <Button onClick={openCreateModal} className="mt-4">
                {t('productForm.add')}
              </Button>
            )}
          </div>
        ) : viewMode === 'grid' ? (
          /* ── Grid View (Cards) ── */
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {items.map((item) => {
              const margin = calcMargin(item);
              const catName =
                item.categoryId?.name ||
                categories.find((c) => c._id === item.categoryId)?.name ||
                t('catalog.general');

              return (
                <div
                  key={item._id}
                  className="bg-surface-raised border border-border rounded-card p-4 shadow-card hover:shadow-card-md transition-shadow flex flex-col justify-between"
                >
                  <div>
                    {/* Card Header: Category & Admin Edit Action */}
                    <div className="flex items-start justify-between gap-2 mb-2.5">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-fg/5 text-fg border border-border">
                        {catName}
                      </span>

                      <RowActions name={item.name} actions={itemActions(item)} className="-m-2.5" />
                    </div>

                    {/* Item Name & SKU */}
                    <h3 className="text-sm font-bold text-fg tracking-tight mb-1">
                      {item.name}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5 mb-3">
                      {item.dailyRate && <Badge variant="info">{t('catalog.dailyBadge')}</Badge>}
                      {item.openPrice && <Badge variant="info">{t('catalog.openBadge')}</Badge>}
                      {item.sku && (
                        <span className="money text-[10px] text-muted bg-fg/5 px-1.5 py-0.5 rounded">
                          {item.sku}
                        </span>
                      )}
                      {item.barcode && (
                        <span className="money text-[9px] text-muted bg-fg/5 px-1.5 py-0.5 rounded">
                          🏷️ {item.barcode}
                        </span>
                      )}
                      <span className="text-[11px] text-muted font-sans">
                        {t('catalog.unitLine')} <strong className="text-muted font-medium">{unitName(item.unit)}</strong>
                      </span>
                    </div>

                    {/* Pricing Grid */}
                    <div className="grid grid-cols-2 gap-2 p-2.5 rounded-md bg-surface border border-border text-xs mb-3">
                      {canSeeCost && (
                        <div>
                          <span className="text-[10px] text-muted block">{t('catalog.cols.cost')}</span>
                          <span className="money font-semibold text-fg">
                            {fmtCurr(item.costPrice)}
                          </span>
                        </div>
                      )}
                      <div>
                        <span className="text-[10px] text-muted block">{t('catalog.cols.price')}</span>
                        <span className="money font-bold text-fg">
                          {noPrice(item) ? t('catalog.noPrice') : fmtCurr(item.sellingPrice)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Card Footer: Margin % & Reorder Level */}
                  <div className="pt-2 border-t border-border flex items-center justify-between text-xs">
                    {canSeeCost && (
                    <div>
                      <span className="text-[10px] text-muted block">{t('catalog.cols.margin')}</span>
                      <span
                        className={`money font-bold ${
                          margin.raw > 0
                            ? 'text-success'
                            : margin.raw < 0
                            ? 'text-danger'
                            : 'text-muted'
                        }`}
                      >
                        <bdi dir="ltr">{margin.value}</bdi>
                      </span>
                    </div>
                    )}

                    <div className="text-end">
                      <span className="text-[10px] text-muted block">{t('catalog.cols.reorder')}</span>
                      <span className="money font-medium text-muted">
                        <bdi dir="ltr">{item.reorderLevel ?? 0}</bdi> {unitName(item.unit)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {pagination && pagination.totalPages > 1 && (
            <div className="mt-4 rounded-card border border-border overflow-hidden">
              <Pagination pagination={pagination} onPageChange={setPage} />
            </div>
          )}
        </>
        ) : (
          /* ── Table View ── */
          <DataTable
            columns={columns}
            data={items}
            loading={loading}
            emptyMessage={t('catalog.emptyTable')}
            pagination={pagination}
            onPageChange={setPage}
          />
        )}

        {/* ── Add / Edit Product ─────────────────────────────────────── */}
        <ProductFormDialog
          open={addOpen || editing.open}
          onOpenChange={(open) => {
            if (open) return;
            setAdding(null);
            setEditing((d) => ({ ...d, open: false }));
          }}
          item={addOpen ? null : editing.item}
          categories={categories}
          defaultCategoryId={selectedCategory}
          onSaved={() => fetchItemsData()}
        />

        <RepackDialog item={repacking} onClose={() => setRepacking(null)} onChanged={fetchItemsData} />

        {/* ── Add Category Modal (Admin Only) ─────────────────────────── */}
        <Modal
          isOpen={catModalOpen}
          onClose={() => setCatModalOpen(false)}
          title={t('categoryForm.addTitle')}
        >
          <CategoryForm
            allowMany
            onSaveMany={(names) => createCategories(names)}
            onSavedMany={afterCategoriesCreated}
            onCancel={() => setCatModalOpen(false)}
          />
        </Modal>

        {/* ── Deactivate Item Dialog ──────────────────────────────────── */}
        <ConfirmDialog
          isOpen={deactivateOpen}
          onClose={() => !deactivating && setDeactivateOpen(false)}
          onConfirm={handleDeactivateConfirm}
          loading={deactivating}
          title={t('catalog.archiveTitle')}
          message={t('catalog.archiveBody', { name: deactivateTarget?.name ?? '' })}
        />
      </div>
    </DashboardLayout>
  );
}
