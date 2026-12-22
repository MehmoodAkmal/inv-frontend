import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { BranchDot, EmptyState, PageHeader, branchColorClass, buttonVariants } from '../../../design-system';
import { getStockCountById } from '../../../services/stockCountService';
import { useCanSeeCost } from '../../../utils/useCanSeeCost';
import { formatDateTime, idOf, nameOf, unwrap, useStockAccess } from '../stockShared';
import StatusBadge from '../parts/StatusBadge';
import ListSkeleton from '../parts/ListSkeleton';
import StockIcon from '../parts/StockIcon';
import CountSheet from './CountSheet';
import CountReview from './CountReview';

/** One stock count: the counting sheet while it is open, the review after. */
export default function CountScreen() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const { isOwner, can, branches } = useStockAccess();
  const showValue = useCanSeeCost();
  const q = useQuery({ queryKey: ['stockCount', id], queryFn: () => getStockCountById(id).then(unwrap) });
  const count = q.data;

  const back = (
    <Link to="/stock/counts" className={buttonVariants({ variant: 'secondary' })}>
      {t('counts.actions.allCounts')}
    </Link>
  );

  if (q.isLoading) {
    return (
      <div className="mx-auto max-w-[1280px]">
        <ListSkeleton rows={8} />
      </div>
    );
  }
  if (q.isError || !count) {
    return (
      <EmptyState
        icon={<StockIcon name="clipboard" />}
        title={t('stock.errors.loadTitle')}
        message={t('counts.errors.notFound')}
        action={back}
      />
    );
  }

  const isDraft = count.status === 'draft';
  return (
    <div className="mx-auto max-w-[1280px]">
      <PageHeader
        title={isDraft ? t('counts.sheet.title') : t('counts.review.title')}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5">
              <BranchDot colorClass={branchColorClass(idOf(count.branchId), branches)} />
              {nameOf(count.branchId, branches)}
            </span>
            <span>· {count.categoryId?.name ?? t('counts.start.allProducts')}</span>
            <span>· {formatDateTime(count.submittedAt ?? count.createdAt, i18n.language)}</span>
            <StatusBadge kind="count" status={count.status} />
          </span>
        }
        actions={back}
      />
      {isDraft && can('stockCounts', 'create') ? (
        <CountSheet count={count} />
      ) : isDraft ? (
        <p className="text-body-sm text-muted">{t('counts.errors.cannotCount')}</p>
      ) : (
        <CountReview count={count} canApprove={isOwner && can('stockCounts', 'approve')} showValue={showValue} />
      )}
    </div>
  );
}
