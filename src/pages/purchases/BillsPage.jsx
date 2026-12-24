import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { BranchDot, Button, EmptyState, NativeSelect, PageHeader, branchColorClass, buttonVariants, cn, focusRing } from '../../design-system';
import { SEARCH_DELAY_MS } from '../../utils/useServerList';
import { useMoney } from '../dayclose/useMoney';
import { isolate } from '../dayclose/closeShare';
import { BranchFilter, SearchFilter } from '../filters/FilterParts';
import ListSkeleton from '../stock/parts/ListSkeleton';
import StockIcon from '../stock/parts/StockIcon';
import StockSubnav from '../stock/parts/StockSubnav';
import { formatDate, formatDateTime, nameOf } from '../stock/stockShared';
import { suppliersQuery } from '../suppliers/supplierQueries';
import BillBadge from './BillBadge';
import { billsQuery } from './purchaseQueries';
import { billTitle, isMissingRoute } from './purchaseRules';
import { useBillAccess } from './useBillAccess';

const PAGE_SIZE = 20;
const ALL = 'all'; // "All branches" chosen here, also when the top bar shows one branch

function BillRow({ bill, branches, showSupplier, from }) {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  const branch = bill.branch?.name || nameOf(bill.branch?.id, branches);
  return (
    <li>
      <Link
        to={`/stock/bills/${bill.id}`}
        state={{ from }}
        className={cn(
          'block rounded-lg border border-border bg-surface-raised px-4 py-3 shadow-sm hover:bg-surface',
          focusRing
        )}
        data-testid="bill-row"
      >
        <span className="flex items-start justify-between gap-3">
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="min-w-0 break-words text-body font-semibold text-fg">{billTitle(bill.number, t)}</span>
            <BillBadge bill={bill} />
          </span>
          <span className="money shrink-0 text-body font-bold text-fg">
            <bdi dir="ltr">{money(bill.total)}</bdi>
          </span>
        </span>
        <span className="block">
          {showSupplier && bill.supplier !== undefined && (
            <span className="block break-words text-body-sm text-fg">{bill.supplier?.name || t('bills.noSupplier')}</span>
          )}
          <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-caption text-muted">
            {branch && (
              <>
                <BranchDot colorClass={branchColorClass(bill.branch.id, branches)} />
                <span>{branch}</span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>{t('bills.products', { count: bill.lineCount })}</span>
          </span>
          <span className="block text-caption text-muted">
            {[
              bill.date && t('bills.statement.date', { date: formatDate(bill.date, i18n.language) }),
              t('bills.receivedOn', { time: formatDateTime(bill.createdAt, i18n.language) }),
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </span>
        <span className="block">
          {bill.back > 0 && (
            <span className="block text-caption text-danger">{t('bills.backOf', { amount: isolate(money(bill.back)) })}</span>
          )}
          {showSupplier && bill.supplier && bill.paid !== undefined && (
            <span className="block text-caption text-muted">
              {t('bills.paidWhenReceived')} <bdi dir="ltr" className="money">{money(bill.paid)}</bdi>
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}

/** Every purchase bill, newest first. Filters and page are in the address, so Back from a bill returns to the same list. */
export default function BillsPage() {
  const { t } = useTranslation();
  const { isOwner, branchId: topBranch, branches, canSuppliers } = useBillAccess();
  const [params, setParams] = useSearchParams();
  const supplierId = canSuppliers ? (params.get('supplier') ?? '') : '';
  const chosen = params.get('branch') ?? topBranch;
  const branchId = isOwner && chosen !== ALL ? chosen : '';
  const search = params.get('q') ?? '';
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1);
  const [text, setText] = useState(search);

  const change = (next) =>
    setParams(
      (p) => {
        // A new filter starts again from the first page
        for (const [key, value] of Object.entries({ page: '', ...next })) {
          if (value) p.set(key, value);
          else p.delete(key);
        }
        return p;
      },
      { replace: true }
    );

  // Ask the server a moment after the last letter
  const typed = text.trim();
  useEffect(() => {
    if (typed === search) return undefined;
    const timer = setTimeout(
      () =>
        setParams(
          (p) => {
            if (typed) p.set('q', typed);
            else p.delete('q');
            p.delete('page');
            return p;
          },
          { replace: true }
        ),
      typed ? SEARCH_DELAY_MS : 0
    );
    return () => clearTimeout(timer);
  }, [typed, search, setParams]);

  const q = useQuery(
    billsQuery({
      ...(supplierId ? { supplierId } : {}),
      ...(branchId ? { branchId } : {}),
      ...(search ? { search } : {}),
      page,
      limit: PAGE_SIZE,
    })
  );
  const suppliers = useQuery({ ...suppliersQuery(), enabled: canSuppliers });
  const bills = q.data?.bills ?? [];
  const filtered = Boolean(supplierId || search || (isOwner && branchId));
  const clear = () => {
    setText('');
    change({ supplier: '', q: '', branch: isOwner ? ALL : '' });
  };

  let body;
  if (q.isLoading) body = <ListSkeleton rows={6} className="h-20" />;
  else if (q.isError) {
    body = isMissingRoute(q.error) ? (
      <EmptyState icon={<StockIcon name="clipboard" />} title={t('bills.errors.notAvailableTitle')} message={t('bills.errors.notAvailable')} />
    ) : (
      <EmptyState
        icon={<StockIcon name="clipboard" />}
        title={t('stock.errors.loadTitle')}
        message={t('stock.errors.load')}
        action={{ label: t('stock.errors.retry'), onClick: () => q.refetch() }}
      />
    );
  } else if (bills.length === 0 && page === 1) {
    body = filtered ? (
      <EmptyState
        icon={<StockIcon name="search" />}
        title={t('bills.empty.noMatchTitle')}
        message={t('bills.empty.noMatch')}
        action={{ label: t('bills.empty.clear'), onClick: clear }}
      />
    ) : (
      <EmptyState
        icon={<StockIcon name="clipboard" />}
        title={t('bills.empty.title')}
        message={t('bills.empty.message')}
        action={
          <Link to="/stock/in" className={buttonVariants()}>
            {t('bills.new')}
          </Link>
        }
      />
    );
  } else {
    body = (
      <>
        <ul className="flex flex-col gap-2" data-testid="bill-list" aria-busy={q.isPlaceholderData}>
          {bills.map((b) => (
            <BillRow key={b.id} bill={b} branches={branches} showSupplier={canSuppliers} from={`?${params}`} />
          ))}
        </ul>
        {(page > 1 || q.data.hasMore) && (
          <nav aria-label={t('stock.pager.label')} className="mt-4 flex items-center justify-between gap-2">
            <Button variant="secondary" disabled={page <= 1} onClick={() => change({ page: page > 2 ? String(page - 1) : '' })}>
              {t('stock.pager.previous')}
            </Button>
            <span className="text-body-sm text-muted">{t('bills.page', { page })}</span>
            <Button
              variant="secondary"
              disabled={!q.data.hasMore || q.isPlaceholderData}
              onClick={() => change({ page: String(page + 1) })}
            >
              {t('stock.pager.next')}
            </Button>
          </nav>
        )}
      </>
    );
  }

  return (
    <div className="mx-auto max-w-[1000px]">
      <StockSubnav />
      <PageHeader
        title={t('bills.title')}
        description={t('bills.description')}
        actions={
          <Link to="/stock/in" className={buttonVariants()}>
            {t('bills.new')}
          </Link>
        }
      />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SearchFilter
          className="w-full"
          label={t('bills.filters.number')}
          placeholder={t('bills.filters.numberHint')}
          value={text}
          onChange={setText}
        />
        {canSuppliers && (
          <NativeSelect
            label={t('bills.filters.supplier')}
            value={supplierId}
            onChange={(v) => change({ supplier: v })}
            options={[
              { value: '', label: t('bills.filters.allSuppliers') },
              ...(suppliers.data ?? []).map((s) => ({ value: s._id, label: s.name })),
            ]}
          />
        )}
        {isOwner && branches.length > 1 && (
          <BranchFilter className="w-full" value={branchId} onChange={(v) => change({ branch: v || ALL })} branches={branches} />
        )}
      </div>
      {body}
    </div>
  );
}
