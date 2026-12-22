import { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, FormError, NativeSelect, SearchInput } from '../design-system';
import { getStock } from '../services/stockService';
import MinimalLayout from '../components/layout/MinimalLayout';
import { StatCard, DataTable } from '../components/ui';
import { formatCategoryName } from '../utils/formatters';
import { useCurrency } from '../utils/currency';

export default function CashierStockLookup() {
  const [stockList, setStockList] = useState([]);
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState(''); // '' | 'in_stock' | 'low_stock' | 'out_of_stock'
  const [selectedCategory, setSelectedCategory] = useState('ALL');

  const fetchStock = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      // Scoped automatically to cashier's branch by backend
      const res = await getStock();
      if (res.data?.success) {
        setStockList(res.data.data || []);
      }
    } catch (err) {
      console.error('Failed to load stock inventory:', err);
      // Shown in place of the table, with "Try again"
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStock();
  }, [fetchStock]);

  // Extract unique categories from items
  const categories = useMemo(() => {
    const map = new Map();
    stockList.forEach((s) => {
      const cat = s.itemId?.categoryId;
      if (cat && typeof cat === 'object' && cat._id) {
        map.set(cat._id, cat.name);
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [stockList]);

  // Summary Metrics
  const metrics = useMemo(() => {
    let inStock = 0;
    let lowStock = 0;
    let outOfStock = 0;

    stockList.forEach((s) => {
      const qty = s.quantity ?? 0;
      const reorder = s.itemId?.reorderLevel ?? 5;
      if (qty <= 0) outOfStock++;
      else if (qty <= reorder) lowStock++;
      else inStock++;
    });

    return {
      totalSKUs: stockList.length,
      inStock,
      lowStock,
      outOfStock,
    };
  }, [stockList]);

  // Filtered stock items
  const filteredStock = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    return stockList.filter((s) => {
      const item = s.itemId;
      if (!item) return false;

      // Category filter
      if (selectedCategory !== 'ALL') {
        const catId = typeof item.categoryId === 'object' ? item.categoryId?._id : item.categoryId;
        if (catId !== selectedCategory) return false;
      }

      // Status filter
      const qty = s.quantity ?? 0;
      const reorder = item.reorderLevel ?? 5;
      if (statusFilter === 'in_stock' && (qty <= reorder || qty <= 0)) return false;
      if (statusFilter === 'low_stock' && (qty <= 0 || qty > reorder)) return false;
      if (statusFilter === 'out_of_stock' && qty > 0) return false;

      // Search (Name or SKU)
      if (q) {
        const name = (item.name || '').toLowerCase();
        const sku = (item.sku || '').toLowerCase();
        const catName = (item.categoryId?.name || '').toLowerCase();
        if (!name.includes(q) && !sku.includes(q) && !catName.includes(q)) {
          return false;
        }
      }

      return true;
    });
  }, [stockList, searchQuery, selectedCategory, statusFilter]);

  // Table Columns
  const columns = [
    {
      key: 'name',
      label: t('stockLookup.cols.product'),
      sortable: true,
      render: (_, row) => {
        const item = row.itemId;
        return (
          <div>
            <div className="font-bold text-fg text-sm">
              {item?.name || t('stockLookup.unnamed')}
            </div>
            <div className="flex items-center gap-2 mt-0.5">
              {item?.sku && (
                <span className="money text-xs text-muted">
                  {t('stockLookup.sku', { sku: item.sku })}
                </span>
              )}
              {item?.unit && (
                <span className="text-[11px] text-muted">({item.unit})</span>
              )}
            </div>
          </div>
        );
      },
    },
    {
      key: 'category',
      label: t('stockLookup.cols.category'),
      render: (_, row) => {
        const catName = formatCategoryName(row.itemId?.categoryId?.name || t('stockLookup.general'));
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold capitalize bg-fg/5 text-fg border border-border">
            {catName}
          </span>
        );
      },
    },
    {
      key: 'sellingPrice',
      label: t('stockLookup.cols.price'),
      type: 'currency',
      sortable: true,
      render: (_, row) => (
        <span className="money text-sm font-extrabold text-fg">
          <bdi dir="ltr">{fmtCurr(row.itemId?.sellingPrice)}</bdi>
        </span>
      ),
    },
    {
      key: 'quantity',
      label: t('stockLookup.cols.onHand'),
      type: 'number',
      sortable: true,
      render: (val, row) => {
        const qty = Number(val ?? 0);
        const reorder = row.itemId?.reorderLevel ?? 5;
        const isOut = qty <= 0;
        const isLow = !isOut && qty <= reorder;

        return (
          <div className="flex items-center gap-2">
            <span
              className={`money text-sm font-black ${
                isOut
                  ? 'text-danger'
                  : isLow
                  ? 'text-warning'
                  : 'text-success'
              }`}
            >
              <bdi dir="ltr">{qty}</bdi> {row.itemId?.unit ? t(`setup.units.${row.itemId.unit}`, { defaultValue: row.itemId.unit }) : t('stockLookup.units')}
            </span>
          </div>
        );
      },
    },
    {
      key: 'status',
      label: t('stockLookup.cols.status'),
      align: 'center',
      render: (_, row) => {
        const qty = Number(row.quantity ?? 0);
        const reorder = row.itemId?.reorderLevel ?? 5;

        if (qty <= 0) {
          return (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-danger/10 text-danger border border-danger/25">
              <span className="w-1.5 h-1.5 rounded-full bg-danger" />
              {t('stockLookup.outOfStock')}
            </span>
          );
        }
        if (qty <= reorder) {
          return (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-warning/10 text-warning border border-warning/25">
              <span className="w-1.5 h-1.5 rounded-full bg-warning" />
              {t('stockLookup.lowStockBadge', { n: reorder })}
            </span>
          );
        }
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-success/10 text-success border border-success/25">
            <span className="w-1.5 h-1.5 rounded-full bg-success" />
            {t('stockLookup.inStock')}
          </span>
        );
      },
    },
  ];

  return (
    <MinimalLayout>
      <div className="p-4 sm:p-6 space-y-5 overflow-y-auto max-w-[1600px] mx-auto w-full">
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-border">
          <div>
            <h1 className="text-xl font-bold text-fg tracking-tight flex items-center gap-2">
              <span className="p-2 rounded-xl bg-primary/10 text-primary">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                </svg>
              </span>
              <span>{t('stockLookup.title')}</span>
            </h1>
            <p className="text-xs text-muted mt-1">
              {t('stockLookup.subtitle')}
            </p>
          </div>

          <Button variant="secondary" className="self-start sm:self-auto"
            type="button"
            onClick={fetchStock}
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            <span>{t('stockLookup.refresh')}</span>
          </Button>
        </div>

        {/* ── Summary StatCards ──────────────────────────────────────────────── */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            title={t('stockLookup.stats.total')}
            value={metrics.totalSKUs}
            subtitle={t('stockLookup.stats.totalHint')}
            icon={
              <svg className="w-5 h-5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
            }
          />
          <StatCard
            title={t('stockLookup.stats.inStock')}
            value={metrics.inStock}
            subtitle={t('stockLookup.stats.inStockHint')}
            icon={
              <svg className="w-5 h-5 text-success" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            }
          />
          <StatCard
            title={t('stockLookup.stats.low')}
            value={metrics.lowStock}
            subtitle={t('stockLookup.stats.lowHint')}
            icon={
              <svg className="w-5 h-5 text-warning" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            }
          />
          <StatCard
            title={t('stockLookup.stats.out')}
            value={metrics.outOfStock}
            subtitle={t('stockLookup.stats.outHint')}
            icon={
              <svg className="w-5 h-5 text-danger" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            }
          />
        </div>

        {/* ── Search & Filters Bar ───────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row items-center gap-3 bg-surface-raised p-3 rounded-2xl border border-border shadow-xs">
          {/* Large Search Bar */}
          <div className="flex-1 w-full">
            <SearchInput
              label={t('filters.searchItems')}
              placeholder={t('filters.itemsPlaceholder')}
              value={searchQuery}
              onChange={setSearchQuery}
              autoFocus
            />
          </div>

          {/* Status filter dropdown */}
          <NativeSelect
            label={t('filters.stockLevel')}
            labelHidden
            className="w-full sm:w-44 shrink-0"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: '', label: t('filters.allStockLevels') },
              { value: 'in_stock', label: t('filters.inStockOnly') },
              { value: 'low_stock', label: t('filters.lowStock') },
              { value: 'out_of_stock', label: t('filters.outOfStock') },
            ]}
          />
        </div>

        {/* Category Filter Pills */}
        {categories.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => setSelectedCategory('ALL')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                selectedCategory === 'ALL'
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'bg-surface-raised text-muted border border-border'
              }`}
            >
              {t('stockLookup.allCategories')}
            </button>
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedCategory(c.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize transition-all whitespace-nowrap ${
                  selectedCategory === c.id
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'bg-surface-raised text-muted border border-border'
                }`}
              >
                {formatCategoryName(c.name)}
              </button>
            ))}
          </div>
        )}

        {/* ── DataTable ──────────────────────────────────────────────────────── */}
        {loadFailed && !loading ? (
          <FormError message={t('filters.loadStockFailed')} onRetry={fetchStock} />
        ) : (
        <DataTable
          columns={columns}
          data={filteredStock}
          loading={loading}
          emptyMessage={t('stockLookup.empty')}
          emptySubMessage={
            searchQuery || statusFilter || selectedCategory !== 'ALL'
              ? t('stockLookup.emptyFiltered')
              : t('stockLookup.emptyNone')
          }
        />
        )}
      </div>
    </MinimalLayout>
  );
}
