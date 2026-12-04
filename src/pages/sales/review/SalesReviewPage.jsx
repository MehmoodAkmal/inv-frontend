import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { EmptyState, PageHeader, Tabs, TabsList, TabsTrigger } from '../../../design-system';
import { getSalesForReview, reviewSale } from '../../../services/saleService';
import ListSkeleton from '../../stock/parts/ListSkeleton';
import { branchParam, errorMessage, useStockAccess } from '../../stock/stockShared';
import ReviewCard from './ReviewCard';
import ReviewDialog from './ReviewDialog';

/**
 * Sales to review (owner, and managers with sales.review): sales made offline
 * that sold more than the branch had in stock. Someone checks the shelf and
 * either corrects the stock or accepts the sale as it is.
 */
export default function SalesReviewPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { branchId } = useStockAccess();
  const [status, setStatus] = useState('pending');
  const [decision, setDecision] = useState(null); // { sale, resolution }

  const q = useQuery({
    queryKey: ['sales', 'review', status, branchId],
    queryFn: () => getSalesForReview({ status, limit: 100, ...branchParam(branchId) }).then((res) => res?.data),
  });
  const list = q.data?.data ?? [];

  const mutation = useMutation({
    mutationFn: ({ sale, resolution, note }) => reviewSale(sale._id, { resolution, ...(note ? { note } : {}) }),
    onSuccess: (_res, vars) => {
      toast.success(t(`salesReview.toast.${vars.resolution}`));
      setDecision(null);
      qc.invalidateQueries({ queryKey: ['sales', 'review'] });
      qc.invalidateQueries({ queryKey: ['home'] });
    },
    onError: (err) => {
      toast.error(errorMessage(err, t('salesReview.toast.failed')));
      if (err?.response?.status === 409) {
        setDecision(null);
        qc.invalidateQueries({ queryKey: ['sales', 'review'] });
      }
    },
  });

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t('salesReview.title')} description={t('salesReview.description')} />
      <Tabs value={status} onValueChange={setStatus}>
        <TabsList>
          <TabsTrigger value="pending">{t('salesReview.tabs.pending')}</TabsTrigger>
          <TabsTrigger value="reviewed">{t('salesReview.tabs.reviewed')}</TabsTrigger>
        </TabsList>
      </Tabs>
      <div className="pt-4">
        {q.isLoading ? (
          <ListSkeleton />
        ) : q.isError ? (
          <EmptyState title={t('salesReview.loadFailed')} message={errorMessage(q.error, '')} />
        ) : list.length === 0 ? (
          <EmptyState
            title={status === 'pending' ? t('salesReview.emptyPending') : t('salesReview.emptyReviewed')}
            message={status === 'pending' ? t('salesReview.emptyPendingHelp') : undefined}
          />
        ) : (
          <ul className="flex flex-col gap-3" data-testid="review-list">
            {list.map((sale) => (
              <ReviewCard key={sale._id} sale={sale} onDecide={(s, resolution) => setDecision({ sale: s, resolution })} />
            ))}
          </ul>
        )}
      </div>
      <ReviewDialog
        resolution={decision?.resolution ?? null}
        loading={mutation.isPending}
        onOpenChange={(o) => !o && setDecision(null)}
        onConfirm={(note) => mutation.mutate({ ...decision, note })}
      />
    </div>
  );
}
