import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, Dialog, DialogContent, DialogFooter, FormError, Skeleton, focusRing, cn } from '../../design-system';
import { deactivateBranch, getCloseCheck } from '../../services/branchService';
import { useCurrency } from '../../utils/currency';
import { errorMessage } from '../stock/stockShared';
import { BLOCKER_LINKS, blockedByServer, lineValues, readCloseCheck } from './closeRules';

/** One line: what stops (or warns about) the closing, in plain words, with a link to fix it. */
function Line({ item, tone }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const link = BLOCKER_LINKS[item.code];
  return (
    <li className="flex flex-col gap-1 rounded-md border border-border bg-surface px-3 py-2">
      <p className={cn('text-body-sm font-medium', tone === 'danger' ? 'text-danger' : 'text-warning')}>
        {t(`branches.closeCheck.${item.code}`, { ...lineValues(item, (n) => fmtCurr(n, 0)), defaultValue: item.text })}
      </p>
      {item.code === 'MONEY_ACCOUNTS' && Array.isArray(item.accounts) && item.accounts.length > 0 && (
        <p className="text-caption text-muted">
          {item.accounts.map((a) => `${a.name}: ${fmtCurr(a.amount ?? 0, 0)}`).join(' · ')}
        </p>
      )}
      {tone === 'danger' && link && (
        <Link to={link} className={cn('w-fit rounded text-caption font-semibold text-primary hover:underline', focusRing)}>
          {t(`branches.closeCheck.fix.${item.code}`)}
        </Link>
      )}
    </li>
  );
}

/**
 * "Close this branch?" It first asks the server what is still in the branch
 * (stock, cash, transfers on the road, a day close waiting for you). Anything
 * listed as a blocker must be sorted out first, so Close stays off. Customer
 * dues are only a warning. If the answer changes between the check and the tap,
 * the server's refusal fills the same list.
 */
export default function CloseBranchDialog({ branch, onOpenChange, onClosed }) {
  const { t } = useTranslation();
  const [late, setLate] = useState(null); // blockers found by the server when closing
  const id = branch?._id;

  const check = useQuery({
    queryKey: ['branches', 'close-check', id],
    queryFn: () => getCloseCheck(id).then(readCloseCheck),
    enabled: Boolean(id),
    gcTime: 0, // always a fresh answer: stock and cash change all day
  });

  const close = useMutation({
    mutationFn: () => deactivateBranch(id),
    onSuccess: () => {
      toast.success(t('branches.toast.closed', { name: branch.name }));
      onClosed?.(branch);
    },
    onError: (err) => setLate(blockedByServer(err)),
  });

  const result = late ?? check.data;
  const blockers = result?.blockers ?? [];
  const warnings = result?.warnings ?? [];
  const blocked = blockers.length > 0;
  const loadFailed = Boolean(id) && check.isError;
  const otherError = close.isError && !late ? errorMessage(close.error, t('branches.toast.closeFailed')) : null;

  const handleOpenChange = (o) => {
    if (!o) {
      close.reset();
      setLate(null);
    }
    onOpenChange(o);
  };

  return (
    <Dialog open={Boolean(branch)} onOpenChange={handleOpenChange}>
      <DialogContent
        title={t('branches.confirmClose.title', { name: branch?.name ?? '' })}
        description={t('branches.confirmClose.body')}
      >
        <div className="flex flex-col gap-3" aria-live="polite">
          {check.isLoading && !late ? (
            <div className="flex flex-col gap-2" aria-busy="true">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : loadFailed && !late ? (
            <FormError message={t('branches.closeCheck.loadFailed')} onRetry={() => check.refetch()} />
          ) : (
            <>
              {blocked && (
                <section aria-label={t('branches.closeCheck.blockedTitle')} className="flex flex-col gap-2">
                  <p className="text-body-sm font-semibold text-fg">{t('branches.closeCheck.blockedTitle')}</p>
                  <ul className="flex flex-col gap-2" data-testid="close-blockers">
                    {blockers.map((b) => (
                      <Line key={b.code} item={b} tone="danger" />
                    ))}
                  </ul>
                </section>
              )}
              {warnings.length > 0 && (
                <section aria-label={t('branches.closeCheck.warnTitle')} className="flex flex-col gap-2">
                  <p className="text-body-sm font-semibold text-fg">{t('branches.closeCheck.warnTitle')}</p>
                  <ul className="flex flex-col gap-2" data-testid="close-warnings">
                    {warnings.map((w) => (
                      <Line key={w.code} item={w} tone="warning" />
                    ))}
                  </ul>
                </section>
              )}
              {!blocked && !check.isLoading && <p className="text-body-sm text-muted">{t('branches.closeCheck.allClear')}</p>}
            </>
          )}
          <FormError message={otherError} />
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={() => handleOpenChange(false)}>
            {t('stock.actions.goBack')}
          </Button>
          <Button
            variant="danger"
            loading={close.isPending}
            disabled={blocked || check.isLoading || (loadFailed && !late)}
            onClick={() => close.mutate()}
          >
            {t('branches.confirmClose.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
