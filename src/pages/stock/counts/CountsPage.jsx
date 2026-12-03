import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { BranchDot, Button, EmptyState, PageHeader, branchColorClass, buttonVariants, cn, focusRing } from '../../../design-system';
import { getStockCounts } from '../../../services/stockCountService';
import { branchParam, formatDateTime, idOf, nameOf, useStockAccess } from '../stockShared';
import StatusBadge from '../parts/StatusBadge';
import QuickFilter from '../parts/QuickFilter';
import ListSkeleton from '../parts/ListSkeleton';
import Pager from '../parts/Pager';
import StockIcon from '../parts/StockIcon';
import StockSubnav from '../parts/StockSubnav';
import StartCountDialog from './StartCountDialog';

const STATUSES = ['all', 'draft', 'submitted', 'approved', 'rejected'];

/** Stock counts: started, waiting for approval, and done. */
export default function CountsPage() {
  const { t, i18n } = useTranslation();
  const { isOwner, can, branchId, branches } = useStockAccess();
  const [params, setParams] = useSearchParams();
  const status = STATUSES.includes(params.get('status')) ? params.get('status') : 'all';
  const startOpen = params.get('start') === '1';
  const [page, setPage] = useState(1);
  const canCreate = can('stockCounts', 'create');

  const setParam = (key, value) =>
    setParams(
      (p) => {
        if (value) p.set(key, value);
        else p.delete(key);
        return p;
      },
      { replace: true }
    );

  const query = { ...branchParam(branchId), ...(status !== 'all' ? { status } : {}), page, limit: 20 };
  const list = useQuery({
    queryKey: ['stockCounts', 'list', query],
    queryFn: () => getStockCounts(query).then((r) => r.data),
  });
  const rows = list.data?.data ?? [];

  let body;
  if (list.isLoading) body = <ListSkeleton rows={4} className="h-20" />;
  else if (list.isError) {
    body = (
      <EmptyState
        icon={<StockIcon name="clipboard" />}
        title={t('stock.errors.loadTitle')}
        message={t('stock.errors.load')}
        action={{ label: t('stock.errors.retry'), onClick: () => list.refetch() }}
      />
    );
  } else if (rows.length === 0) {
    body = (
      <EmptyState
        icon={<StockIcon name="clipboard" />}
        title={t(`counts.empty.${status}.title`)}
        message={t(`counts.empty.${status}.message`)}
        action={canCreate ? { label: t('counts.actions.start'), onClick: () => setParam('start', '1') } : undefined}
      />
    );
  } else {
    body = (
      <>
        <ul className="flex flex-col gap-2">
          {rows.map((c) => (
            <li key={c._id}>
              <Link
                to={`/stock/counts/${c._id}`}
                className={cn(
                  'flex flex-col gap-2 rounded-lg border border-border bg-surface-raised p-3 hover:bg-surface sm:flex-row sm:items-center',
                  focusRing
                )}
              >
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-fg">
                      <BranchDot colorClass={branchColorClass(idOf(c.branchId), branches)} />
                      {nameOf(c.branchId, branches)}
                    </span>
                    <span className="text-body-sm text-muted">· {c.categoryId?.name ?? t('counts.start.allProducts')}</span>
                    <StatusBadge kind="count" status={c.status} />
                  </p>
                  <p className="mt-0.5 text-caption text-muted">
                    {t('counts.list.progress', { counted: c.countedCount ?? 0, total: c.lineCount ?? 0 })}
                    {c.status !== 'draft' && ` · ${t('counts.list.differences', { count: c.differenceCount ?? 0 })}`}
                    {' · '}
                    {formatDateTime(c.submittedAt ?? c.createdAt, i18n.language)}
                  </p>
                </div>
                <span className={cn(buttonVariants({ variant: c.status === 'draft' || (isOwner && c.status === 'submitted') ? 'primary' : 'secondary', size: 'sm' }), 'shrink-0')}>
                  {c.status === 'draft' ? t('counts.actions.continue') : isOwner && c.status === 'submitted' ? t('counts.actions.review') : t('counts.actions.view')}
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <Pager pagination={list.data?.pagination} page={page} onPage={setPage} />
      </>
    );
  }

  return (
    <div className="mx-auto max-w-[1280px]">
      <StockSubnav />
      <PageHeader
        title={t('counts.title')}
        description={t('counts.description')}
        actions={canCreate && <Button onClick={() => setParam('start', '1')}>{t('counts.actions.start')}</Button>}
      />
      <QuickFilter
        className="mb-4"
        label={t('adjustments.filter')}
        value={status}
        onChange={(s) => {
          setPage(1);
          setParam('status', s === 'all' ? null : s);
        }}
        options={STATUSES.map((s) => ({ value: s, label: t(`counts.statusFilter.${s}`) }))}
      />
      {body}
      {canCreate && <StartCountDialog open={startOpen} onOpenChange={(o) => setParam('start', o ? '1' : null)} />}
    </div>
  );
}
