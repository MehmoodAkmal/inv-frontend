import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { BranchDot, Button, EmptyState, PageHeader, branchColorClass, cn } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import { useCanSeeCost } from '../../../utils/useCanSeeCost';
import { messageText, parseServerError } from '../../../forms';
import { approveAdjustment, getAdjustments, rejectAdjustment } from '../../../services/adjustmentService';
import { branchParam, errorMessage, formatDateTime, formatQty, idOf, nameOf, unwrap, useStockAccess } from '../stockShared';
import StatusBadge from '../parts/StatusBadge';
import QuickFilter from '../parts/QuickFilter';
import ListSkeleton from '../parts/ListSkeleton';
import Pager from '../parts/Pager';
import StockIcon from '../parts/StockIcon';
import StockSubnav from '../parts/StockSubnav';
import ConfirmDialog from '../parts/ConfirmDialog';
import AdjustDrawer from './AdjustDrawer';

const STATUSES = ['all', 'pending', 'applied', 'rejected'];
const personName = (p) => (p ? [p.firstName, p.lastName].filter(Boolean).join(' ') : '');

/** Stock added or removed by hand, with the owner's approvals. */
export default function AdjustmentsPage() {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const qc = useQueryClient();
  const { isOwner, can, branchId, branches } = useStockAccess();
  const canSeeCost = useCanSeeCost();
  const [params, setParams] = useSearchParams();
  const status = STATUSES.includes(params.get('status')) ? params.get('status') : 'all';
  const newOpen = params.get('new') === '1';
  const [page, setPage] = useState(1);
  const [rejecting, setRejecting] = useState(null);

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
    queryKey: ['adjustments', 'list', query],
    queryFn: () => getAdjustments(query).then((r) => r.data),
  });

  const done = (msg) => () => {
    toast.success(msg);
    qc.invalidateQueries({ queryKey: ['adjustments'] });
    qc.invalidateQueries({ queryKey: ['stock'] });
    qc.invalidateQueries({ queryKey: ['home'] });
  };
  const approve = useMutation({
    mutationFn: (id) => approveAdjustment(id).then(unwrap),
    onSuccess: done(t('adjustments.toast.approved')),
    onError: (e) => toast.error(errorMessage(e, t('adjustments.toast.failed'))),
  });
  const reject = useMutation({
    mutationFn: ({ id, reason }) => rejectAdjustment(id, reason ? { reason } : {}).then(unwrap),
    onSuccess: () => {
      done(t('adjustments.toast.rejected'))();
      setRejecting(null);
    },
  });
  // A failed reject is told inside its dialog (reason box or above the buttons).
  const rejectError = reject.error ? parseServerError(reject.error, { fieldNames: ['reason'] }) : null;

  const canCreate = can('adjustments', 'create');
  const canApprove = isOwner && can('adjustments', 'approve');
  const rows = list.data?.data ?? [];

  let body;
  if (list.isLoading) body = <ListSkeleton rows={5} className="h-20" />;
  else if (list.isError) {
    body = (
      <EmptyState
        icon={<StockIcon name="adjust" />}
        title={t('stock.errors.loadTitle')}
        message={t('stock.errors.load')}
        action={{ label: t('stock.errors.retry'), onClick: () => list.refetch() }}
      />
    );
  } else if (rows.length === 0) {
    body = (
      <EmptyState
        icon={<StockIcon name="adjust" />}
        title={t(`adjustments.empty.${status}.title`)}
        message={t(`adjustments.empty.${status}.message`)}
        action={canCreate && status !== 'rejected' ? { label: t('stock.actions.adjust'), onClick: () => setParam('new', '1') } : undefined}
      />
    );
  } else {
    body = (
      <>
        <ul className="flex flex-col gap-2">
          {rows.map((a) => {
            const up = a.quantityChange > 0;
            return (
              <li key={a._id} className="flex flex-col gap-3 rounded-lg border border-border bg-surface-raised p-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-fg">{a.itemId?.name ?? a.itemName}</span>
                    <StatusBadge kind="adjustment" status={a.status} />
                  </p>
                  <p className="mt-0.5 text-body-sm text-fg">
                    <span className={cn('money font-semibold', up ? 'text-success' : 'text-danger')}>
                      {formatQty(a.quantityChange, { sign: true })}
                    </span>
                    {' · '}
                    {t(`adjustments.reasons.${a.reason}`)}
                    {a.note ? ` — ${a.note}` : ''}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-caption text-muted">
                    <BranchDot colorClass={branchColorClass(idOf(a.branchId), branches)} />
                    <span>{nameOf(a.branchId, branches)}</span>
                    {canSeeCost && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="money">{fmtCurr(a.value, 0)}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{formatDateTime(a.createdAt, i18n.language)}</span>
                    {personName(a.createdBy) && <span>· {personName(a.createdBy)}</span>}
                  </p>
                  {a.status === 'rejected' && a.rejectionReason && (
                    <p className="mt-1 text-caption text-danger">{t('adjustments.list.rejectedBecause', { reason: a.rejectionReason })}</p>
                  )}
                  {a.stockCountId && <p className="mt-1 text-caption text-muted">{t('adjustments.list.fromCount')}</p>}
                </div>
                {canApprove && a.status === 'pending' && (
                  <div className="flex shrink-0 gap-2">
                    <Button size="sm" loading={approve.isPending && approve.variables === a._id} onClick={() => approve.mutate(a._id)}>
                      {t('adjustments.actions.approve')}
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => setRejecting(a)}>
                      {t('adjustments.actions.reject')}
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <Pager pagination={list.data?.pagination} page={page} onPage={setPage} />
      </>
    );
  }

  return (
    <div className="mx-auto max-w-[1280px]">
      <StockSubnav />
      <PageHeader
        title={t('adjustments.title')}
        description={t('adjustments.description')}
        actions={canCreate && <Button onClick={() => setParam('new', '1')}>{t('stock.actions.adjust')}</Button>}
      />
      <QuickFilter
        className="mb-4"
        label={t('adjustments.filter')}
        value={status}
        onChange={(s) => {
          setPage(1);
          setParam('status', s === 'all' ? null : s);
        }}
        options={STATUSES.map((s) => ({ value: s, label: t(`adjustments.statusFilter.${s}`) }))}
      />
      {body}

      <ConfirmDialog
        open={Boolean(rejecting)}
        onOpenChange={(o) => {
          if (o) return;
          setRejecting(null);
          reject.reset();
        }}
        title={t('adjustments.reject.title')}
        description={
          rejecting
            ? t('adjustments.reject.description', {
                name: rejecting.itemId?.name ?? rejecting.itemName,
                qty: formatQty(rejecting.quantityChange, { sign: true }),
              })
            : ''
        }
        reasonLabel={t('adjustments.reject.reason')}
        confirmLabel={t('adjustments.actions.reject')}
        loading={reject.isPending}
        error={messageText(t, rejectError?.formError)}
        reasonError={messageText(t, rejectError?.fieldErrors.reason)}
        onConfirm={(reason) => !reject.isPending && reject.mutate({ id: rejecting._id, reason })}
      />
      {canCreate && <AdjustDrawer open={newOpen} onOpenChange={(o) => setParam('new', o ? '1' : null)} />}
    </div>
  );
}
