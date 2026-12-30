import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Badge, Button, EmptyState, FormError, NativeSelect, SearchInput, Skeleton, cn, focusRing } from '../../design-system';
import PackText from '../../components/PackText';
import { useAuth } from '../../context/AuthContext';
import { useCurrency } from '../../utils/currency';
import { formatDateTime } from '../../utils/dates';
import { formatCategoryName } from '../../utils/formatters';
import { noPrice } from '../../utils/openPrice';
import { fmtQty } from '../../utils/quantity';
import CounterLayout from './CounterLayout';
import { useOnline } from './offline/connectivity';
import { useSaleSync } from './offline/saleSyncContext';
import { useCounterCatalog } from './offline/useCounterCatalog';
import BranchGate from './parts/BranchGate';
import CategoryChips from './parts/CategoryChips';
import CounterIcon from './parts/CounterIcon';
import OtherBranchesStock from './parts/OtherBranchesStock';
import { LOW_STOCK } from './parts/ProductGrid';
import { SORT_KEYS, canLookUpStock, countByStatus, lookupItems, stockStatus } from './stockLookup';
import { useCounterBranch } from './useCounterBranch';
import { useMediaQuery } from './useMediaQuery';
import { minutesBetween, useNow } from './useNow';

const PAGE = 100;
const STATUSES = ['all', 'in_stock', 'low_stock', 'out_of_stock'];
const TONE = { in_stock: 'success', low_stock: 'warning', out_of_stock: 'danger' };
const TEXT = { in_stock: 'text-fg', low_stock: 'text-warning', out_of_stock: 'text-danger' };

/** How many products are in stock, low or out; pressing one shows only those. */
function StatusFilter({ counts, value, onChange }) {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label={t('filters.status')}>
      {STATUSES.map((status) => (
        <button
          key={status}
          type="button"
          aria-pressed={value === status}
          onClick={() => onChange(status)}
          className={cn(
            'min-h-16 rounded-lg border p-3 text-start',
            value === status ? 'border-primary bg-primary/5' : 'border-border bg-surface-raised hover:bg-fg/5',
            focusRing
          )}
        >
          <span className="block text-caption text-muted">{t(`stockLookup.status.${status}`)}</span>
          <span className={cn('money block text-title-sm font-bold', TEXT[status] ?? 'text-fg')}>{counts[status]}</span>
        </button>
      ))}
    </div>
  );
}

function StockRow({ item, others }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const [open, setOpen] = useState(false);
  const status = stockStatus(item);
  const small = [
    item.sku ? t('stockLookup.sku', { sku: item.sku }) : null,
    item.categoryName ? formatCategoryName(item.categoryName) : null,
  ].filter(Boolean);
  return (
    <li className="rounded-lg border border-border bg-surface-raised p-3" data-testid="stock-row">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="ds-name break-words text-body-sm font-semibold text-fg">{item.name || t('stockLookup.unnamed')}</p>
          {small.map((text) => (
            <p key={text} className="truncate text-caption text-muted">
              <bdi>{text}</bdi>
            </p>
          ))}
          <p className="money mt-1 text-body-sm text-fg">
            {noPrice(item) ? t('counter.tile.askPrice') : <bdi dir="ltr">{fmtCurr(item.sellingPrice)}</bdi>}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <p className={cn('text-body font-bold', TEXT[status])}>
            <bdi dir="ltr" className="money">
              {fmtQty(item.stock)}
            </bdi>{' '}
            <span className="text-body-sm font-medium">
              {item.unit ? t(`setup.units.${item.unit}`, { defaultValue: item.unit }) : ''}
            </span>
          </p>
          <PackText qty={item.stock} item={item} />
          <Badge variant={TONE[status]}>{t(`stockLookup.status.${status}`)}</Badge>
        </div>
      </div>
      {others && (
        <>
          <Button
            variant="ghost"
            className="-ms-3 mt-1 text-primary"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {t('stockLookup.other.button')}
          </Button>
          {open && (
            <div className="border-t border-border pt-2">
              <OtherBranchesStock item={item} branchId={others.branchId} branches={others.branches} />
            </div>
          )}
        </>
      )}
    </li>
  );
}

function StockLookup({ branchId, branchName, branches, others }) {
  const { t, i18n } = useTranslation();
  const { user, permissions } = useAuth();
  const online = useOnline();
  const { syncVersion } = useSaleSync();
  const catalog = useCounterCatalog({ organizationId: user?.organizationId, branchId, syncVersion });
  const finePointer = useMediaQuery('(pointer: fine)');
  const now = useNow();
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState('all');
  const [status, setStatus] = useState('all');
  const [sort, setSort] = useState('name');
  const [limit, setLimit] = useState(PAGE);
  const [busy, setBusy] = useState(false);

  // A new choice starts again from the top of the list
  const choose = (set) => (value) => {
    set(value);
    setLimit(PAGE);
  };
  const update = async () => {
    setBusy(true);
    await catalog.refresh();
    setBusy(false);
  };

  const savedAt = catalog.updatedAt ? formatDateTime(catalog.updatedAt, i18n.language) : '';
  const mins = catalog.updatedAt ? minutesBetween(catalog.updatedAt, now) : null;
  let age = '';
  if (mins !== null) {
    if (mins < 1) age = t('stockLookup.updated.justNow');
    else age = mins < 60 ? t('stockLookup.updated.ago', { count: mins }) : t('stockLookup.updated.at', { date: savedAt });
  }

  const items = catalog.items;
  const list = lookupItems(items, { query, categoryId, status, sort });
  const shown = list.slice(0, limit);
  const noCatalog = !catalog.loading && !catalog.catalog;

  let content;
  if (catalog.loading) {
    content = (
      <div className="flex flex-col gap-2" data-testid="stock-loading">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-20" />
        ))}
      </div>
    );
  } else if (noCatalog) {
    // Someone who may see stock but not sell: the server refuses them the catalog
    const useStockPage = online && catalog.error && (user?.role === 'admin' || permissions?.stock?.view);
    content = (
      <EmptyState
        title={online ? t('counter.load.failed') : t('counter.load.offlineTitle')}
        message={catalog.error ?? (online ? t('counter.load.failedHelp') : t('counter.load.offlineHelp'))}
        action={
          online ? (
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={update} loading={busy}>
                {t('counter.load.retry')}
              </Button>
              {useStockPage && (
                <Button asChild variant="secondary">
                  <Link to="/stock">{t('stockLookup.openStockLevels')}</Link>
                </Button>
              )}
            </div>
          ) : null
        }
      />
    );
  } else {
    content = (
      <>
        <StatusFilter counts={countByStatus(items)} value={status} onChange={choose(setStatus)} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <SearchInput
            className="flex-1"
            label={t('filters.searchItems')}
            placeholder={t('filters.itemsPlaceholder')}
            value={query}
            onChange={choose(setQuery)}
            // A scanner types the code and presses Enter: the next scan replaces it
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.select()}
            autoFocus={finePointer}
          />
          <NativeSelect
            label={t('stockLookup.sort.label')}
            labelHidden
            className="sm:w-56"
            value={sort}
            onChange={choose(setSort)}
            options={SORT_KEYS.map((value) => ({ value, label: t(`stockLookup.sort.${value}`) }))}
          />
        </div>
        <CategoryChips categories={catalog.categories} value={categoryId} onChange={choose(setCategoryId)} />
        {shown.length === 0 ? (
          <EmptyState title={items.length ? t('stockLookup.empty') : t('stockLookup.emptyNone')} />
        ) : (
          <ul className="flex flex-col gap-2" data-testid="stock-list">
            {shown.map((item) => (
              <StockRow key={item.id} item={item} others={others && online ? { branchId, branches } : null} />
            ))}
          </ul>
        )}
        {list.length > shown.length && (
          <Button variant="secondary" onClick={() => setLimit(limit + PAGE)}>
            {t('stockLookup.showMore', { count: list.length - shown.length })}
          </Button>
        )}
        <p className="text-caption text-muted">{t('stockLookup.lowHint', { count: LOW_STOCK })}</p>
      </>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 p-3 sm:p-4">
        <header className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-title font-bold text-fg">{t('stockLookup.title')}</h1>
            <p className="text-body-sm text-muted">{branchName || t('stockLookup.help')}</p>
            {age && (
              <p className="text-body-sm font-semibold text-fg" data-testid="stock-age">
                {age}
              </p>
            )}
          </div>
          <div className="flex gap-2">
            {online && !noCatalog && (
              <Button variant="secondary" onClick={update} loading={busy}>
                {!busy && <CounterIcon name="refresh" className="h-4 w-4" />}
                {t('stockLookup.refresh')}
              </Button>
            )}
            <Button asChild className="sm:hidden">
              <Link to="/pos">{t('stockLookup.newSale')}</Link>
            </Button>
          </div>
        </header>

        {!online && catalog.catalog && (
          <p className="rounded-md bg-warning/10 p-3 text-body-sm text-warning" role="status">
            {t('stockLookup.offline', { date: savedAt })}
          </p>
        )}
        {online && catalog.catalog && catalog.error && (
          <FormError message={t('stockLookup.updateFailed')} onRetry={update} />
        )}
        {catalog.catalog && branches.length > 1 && (
          <p className="text-body-sm text-muted">{others ? t('stockLookup.oneBranchOwner') : t('stockLookup.oneBranch')}</p>
        )}
        {content}
      </div>
    </div>
  );
}

function StockForBranch() {
  const { t } = useTranslation();
  const { user, permissions } = useAuth();
  const { isOwner, branchId, branchName, branches, multiBranch, loading, choose } = useCounterBranch();
  const message = (title, text) => (
    <div className="p-4">
      <EmptyState title={title} message={text} />
    </div>
  );
  if (!canLookUpStock(user, permissions)) return message(t('stockLookup.noRight'), t('stockLookup.noRightHelp'));
  if (!branchId) {
    if (isOwner) return loading ? null : <BranchGate branches={branches} onChoose={choose} />;
    return message(t('counter.branch.noneAssigned'), t('counter.branch.noneAssignedHelp'));
  }
  return (
    <StockLookup
      key={branchId}
      branchId={branchId}
      branchName={branchName}
      branches={branches}
      // Only the owner may see every branch (the server gives staff their own)
      others={isOwner && multiBranch}
    />
  );
}

/**
 * /pos/stock: what one branch has, read from the catalog the Counter keeps on
 * this device. Opens offline and never asks for the whole stock list.
 */
export default function StockLookupPage() {
  return (
    <CounterLayout>
      <StockForBranch />
    </CounterLayout>
  );
}
