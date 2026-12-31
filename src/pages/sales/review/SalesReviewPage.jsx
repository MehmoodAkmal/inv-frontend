import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { EmptyState, FormError, PageHeader, Tabs, TabsList, TabsTrigger } from '../../../design-system';
import { parseServerError } from '../../../forms';
import { getSalesForReview, reviewSale } from '../../../services/saleService';
import Pagination from '../../../components/ui/Pagination';
import { useServerList } from '../../../utils/useServerList';
import ListSkeleton from '../../stock/parts/ListSkeleton';
import { branchParam, errorMessage, useStockAccess } from '../../stock/stockShared';
import ReviewCard from './ReviewCard';
import ReviewDialog from './ReviewDialog';
import { reviewBlockedBy, reviewBody } from './reviewUtils';
import { useSaleUnits } from '../../../utils/useSaleUnits';
import { refreshAfterSale } from '../../../utils/salesChanged';

/**
 * Sales to review (owner, and managers with sales.review): sales made offline
 * that sold more than the branch had in stock. Someone checks the shelf and
 * either corrects the stock or accepts the sale as it is. A sale made before an
 * approved stock count can also have its goods put back (owner only).
 */
export default function SalesReviewPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { user, branchId } = useStockAccess();
  const [status, setStatus] = useState('pending');
  const { page, setPage } = useServerList([status, branchId]);
  const [decision, setDecision] = useState(null); // { sale, choice } (reviewChoices)
  // A refused decision: shown in the dialog, or above the list when the sale was already decided (409)
  const [failure, setFailure] = useState(null); // { where: 'dialog' | 'page', fieldErrors, formError }
  const say = (m) => (!m ? undefined : m.key ? t(m.key, { ...m.values, defaultValue: m.text }) : m.text);
  const decide = (next) => {
    setFailure(null);
    setDecision(next);
  };

  const q = useQuery({
    queryKey: ['sales', 'review', status, branchId, page],
    queryFn: () =>
      getSalesForReview({ status, limit: 100, ...(page > 1 ? { page } : {}), ...branchParam(branchId) }).then((res) => res?.data),
  });
  const units = useSaleUnits(q.data?.data);
  const list = (q.data?.data ?? []).map(units);
  // The last sale of the last page was decided: go to the page that is last now
  const lastPage = Math.max(1, q.data?.pagination?.totalPages ?? 1);
  if (q.isSuccess && page > lastPage) setPage(lastPage);

  const mutation = useMutation({
    mutationFn: ({ sale, choice, note }) => reviewSale(sale._id, reviewBody(sale, choice, note)),
    onSuccess: (_res, vars) => {
      toast.success(t(`salesReview.toast.${vars.choice}`));
      decide(null);
      refreshAfterSale(qc);
      // The put-back is saved as a stock correction
      if (vars.choice === 'stock_put_back') qc.invalidateQueries({ queryKey: ['adjustments'] });
    },
    onError: (err) => {
      const parsed = parseServerError(err, { fieldNames: ['note'] });
      if (err?.response?.status === 409) {
        setDecision(null);
        setFailure({ where: 'page', ...parsed });
        qc.invalidateQueries({ queryKey: ['sales', 'review'] });
      } else {
        setFailure({ where: 'dialog', ...parsed });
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
        {failure?.where === 'page' && (
          <FormError
            className="mb-3"
            message={say(failure.formError) ?? say(failure.fieldErrors.note)}
          />
        )}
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
              <ReviewCard
                key={sale._id}
                sale={sale}
                blockedBy={reviewBlockedBy(sale, user)}
                onDecide={(s, choice) => decide({ sale: s, choice })}
              />
            ))}
          </ul>
        )}
        {q.data?.pagination?.totalPages > 1 && (
          <Pagination
            pagination={q.data.pagination}
            onPageChange={(p) => {
              setPage(p);
              window.scrollTo?.(0, 0);
            }}
          />
        )}
      </div>
      <ReviewDialog
        sale={decision?.sale}
        choice={decision?.choice ?? null}
        loading={mutation.isPending}
        formError={failure?.where === 'dialog' ? say(failure.formError) : undefined}
        noteError={failure?.where === 'dialog' ? say(failure.fieldErrors.note) : undefined}
        onOpenChange={(o) => !o && decide(null)}
        onConfirm={(note) => {
          setFailure(null);
          mutation.mutate({ ...decision, note });
        }}
      />
    </div>
  );
}
