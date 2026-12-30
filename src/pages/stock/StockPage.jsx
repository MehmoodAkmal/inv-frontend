import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Button,
  EmptyState,
  PageHeader,
  SearchInput,
  Select,
  buttonVariants,
} from '../../design-system';
import { useStockLevels } from './useStockLevels';
import { useStockColumns } from './useStockColumns';
import { buildStockRows, filterStockRows } from './stockUtils';
import StockTable from './StockTable';
import ProductDrawer from './ProductDrawer';
import QuickFilter from './parts/QuickFilter';
import ListSkeleton from './parts/ListSkeleton';
import { useCanSeeCost } from '../../utils/useCanSeeCost';
import LeftOverStock from './repack/LeftOverStock';
import StockIcon from './parts/StockIcon';
import StockSubnav from './parts/StockSubnav';
import NewTransferDrawer from './transfers/NewTransferDrawer';
import AdjustDrawer from './adjustments/AdjustDrawer';

/** New-design stock screen: one table of products with quantities per branch. */
export default function StockPage() {
  const { t } = useTranslation();
  const { isOwner, can, branchId, columns } = useStockColumns();
  const { stock, items, categories } = useStockLevels(branchId);
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('all');
  const [quick, setQuick] = useState('all');
  const [openRow, setOpenRow] = useState(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [presetItemId, setPresetItemId] = useState(null);

  const rows = useMemo(
    () => buildStockRows(items.data ?? [], stock.data ?? [], columns.map((c) => c.id)),
    [items.data, stock.data, columns]
  );
  const shown = filterStockRows(rows, { search, categoryId, quick });
  const lowCount = rows.filter((r) => r.isLow).length;
  const outCount = rows.filter((r) => r.isOut).length;

  const loading = stock.isLoading || items.isLoading;
  const failed = stock.isError || items.isError;
  const canStockIn = isOwner || can('stock', 'addPurchase');
  const canSeeCost = useCanSeeCost();
  const canTransfer = can('transfers', 'send');
  const canAdjust = can('adjustments', 'create');
  const canCount = can('stockCounts', 'create');

  const openTransfer = (itemId = null) => {
    setPresetItemId(itemId);
    setOpenRow(null);
    setTransferOpen(true);
  };
  const openAdjust = (itemId = null) => {
    setPresetItemId(itemId);
    setOpenRow(null);
    setAdjustOpen(true);
  };

  const categoryOptions = [
    { value: 'all', label: t('stock.filters.allCategories') },
    ...(categories.data ?? []).map((c) => ({ value: String(c._id), label: c.name })),
  ];

  const headerActions = (
    <div className="flex flex-wrap gap-2">
      {canStockIn && (
        <Link to="/stock/in" className={buttonVariants({ variant: 'primary' })}>
          {t('stock.actions.stockIn')}
        </Link>
      )}
      {canTransfer && (
        <Button variant="secondary" onClick={() => openTransfer()}>
          {t('stock.actions.transfer')}
        </Button>
      )}
      {canAdjust && (
        <Button variant="secondary" onClick={() => openAdjust()}>
          {t('stock.actions.adjust')}
        </Button>
      )}
      {canCount && (
        <Link to="/stock/counts?start=1" className={buttonVariants({ variant: 'secondary' })}>
          {t('stock.actions.count')}
        </Link>
      )}
    </div>
  );

  let body;
  if (loading) body = <ListSkeleton rows={8} />;
  else if (failed) {
    body = (
      <EmptyState
        icon={<StockIcon name="box" />}
        title={t('stock.errors.loadTitle')}
        message={t('stock.errors.load')}
        action={{ label: t('stock.errors.retry'), onClick: () => (stock.refetch(), items.refetch()) }}
      />
    );
  } else if (rows.length === 0) {
    body = (
      <EmptyState
        icon={<StockIcon name="box" />}
        title={t('stock.empty.title')}
        message={t('stock.empty.message')}
        action={
          <Link to="/items" className={buttonVariants({ variant: 'primary' })}>
            {t('stock.empty.addProducts')}
          </Link>
        }
      />
    );
  } else if (shown.length === 0) {
    body = (
      <EmptyState
        icon={<StockIcon name="search" />}
        title={t('stock.empty.noMatchTitle')}
        message={t('stock.empty.noMatch')}
        action={{
          label: t('stock.filters.clear'),
          onClick: () => {
            setSearch('');
            setCategoryId('all');
            setQuick('all');
          },
        }}
      />
    );
  } else {
    body = <StockTable rows={shown} columns={columns} onOpen={setOpenRow} />;
  }

  return (
    <div className="mx-auto max-w-[1280px]">
      <StockSubnav />
      <PageHeader title={t('stock.title')} description={t('stock.description')} actions={headerActions} />

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
        <SearchInput
          label={t('stock.filters.search')}
          value={search}
          onChange={setSearch}
          className="lg:max-w-xs lg:flex-1"
        />
        <Select
          aria-label={t('stock.filters.category')}
          value={categoryId}
          onValueChange={setCategoryId}
          options={categoryOptions}
          className="lg:w-56"
        />
        <QuickFilter
          label={t('stock.filters.show')}
          value={quick}
          onChange={setQuick}
          options={[
            { value: 'all', label: t('stock.filters.all'), count: loading ? undefined : rows.length },
            { value: 'low', label: t('stock.filters.low'), count: loading ? undefined : lowCount },
            { value: 'out', label: t('stock.filters.out'), count: loading ? undefined : outCount },
          ]}
        />
      </div>

      {isOwner && <LeftOverStock stock={stock.data} />}
      {body}

      <ProductDrawer
        row={openRow}
        columns={columns}
        branchId={branchId}
        canSeeCost={canSeeCost}
        canViewTransfers={can('transfers', 'view')}
        canUndo={isOwner}
        onOpenChange={(o) => !o && setOpenRow(null)}
        actions={
          openRow && (canTransfer || canAdjust) ? (
            <>
              {canTransfer && (
                <Button variant="secondary" size="sm" onClick={() => openTransfer(openRow.id)}>
                  {t('stock.actions.transferThis')}
                </Button>
              )}
              {canAdjust && (
                <Button variant="secondary" size="sm" onClick={() => openAdjust(openRow.id)}>
                  {t('stock.actions.adjust')}
                </Button>
              )}
            </>
          ) : null
        }
      />

      {canTransfer && (
        <NewTransferDrawer
          open={transferOpen}
          onOpenChange={setTransferOpen}
          presetItemId={presetItemId}
        />
      )}
      {canAdjust && <AdjustDrawer open={adjustOpen} onOpenChange={setAdjustOpen} presetItemId={presetItemId} />}
    </div>
  );
}
