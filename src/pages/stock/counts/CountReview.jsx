import { Fragment, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, Card, cn } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import { getItems } from '../../../services/itemService';
import { messageText, parseServerError } from '../../../forms';
import { approveStockCount, rejectStockCount } from '../../../services/stockCountService';
import { roundQty } from '../../../utils/quantity';
import { formatQty, idOf, unwrap } from '../stockShared';
import { countSummary, keepPopulated } from './countUtils';
import QuickFilter from '../parts/QuickFilter';
import ConfirmDialog from '../parts/ConfirmDialog';

const diffTone = (d) => (d > 0 ? 'text-success' : d < 0 ? 'text-danger' : 'text-muted');

function Total({ label, value, tone }) {
  return (
    <div className="rounded-md border border-border bg-surface-raised p-3">
      <dt className="text-caption text-muted">{label}</dt>
      <dd className={cn('money text-title-sm font-bold', tone ?? 'text-fg')}>{value}</dd>
    </div>
  );
}

/**
 * What moved after the product was counted, so "System" (the stock when it was
 * counted) can be told apart from the stock now.
 */
function MovedNote({ row, approved }) {
  const { t } = useTranslation();
  const start = approved ? row.counted : row.expected;
  if (!row.moved || start === null) return null;
  return (
    <p className="ds-name text-caption text-muted" data-testid="count-moved">
      {t(`counts.review.${approved ? 'stockSet' : 'moved'}${row.moved < 0 ? 'Out' : 'In'}`, {
        start: formatQty(start),
        qty: formatQty(Math.abs(row.moved)),
        end: formatQty(roundQty(start + row.moved)),
      })}
    </p>
  );
}

/** Expected vs counted vs difference, with the owner's Approve / Reject. */
export default function CountReview({ count, canApprove, showValue }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const qc = useQueryClient();
  const [show, setShow] = useState('diff');
  const [rejectOpen, setRejectOpen] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);
  const items = useQuery({ queryKey: ['items', 'active'], queryFn: () => getItems().then(unwrap), enabled: showValue });
  const costById = new Map((items.data ?? []).map((it) => [idOf(it), it.costPrice]));
  const s = countSummary(count.lines, costById);
  const rows = s.rows.filter((r) => (show === 'diff' ? r.difference : show === 'again' ? r.countAgain : show === 'counted' ? r.counted !== null : true));

  const after = (msg) => (updated) => {
    toast.success(msg);
    qc.setQueryData(['stockCount', count._id], (old) => old && keepPopulated(old, updated));
    qc.invalidateQueries({ queryKey: ['stockCounts'] });
    qc.invalidateQueries({ queryKey: ['stock'] });
    qc.invalidateQueries({ queryKey: ['adjustments'] });
    qc.invalidateQueries({ queryKey: ['home'] });
    setApproveOpen(false);
    setRejectOpen(false);
  };
  const approve = useMutation({
    mutationFn: () => approveStockCount(count._id).then(unwrap),
    onSuccess: after(t('counts.toast.approved')),
  });
  const reject = useMutation({
    mutationFn: (reason) => rejectStockCount(count._id, reason ? { reason } : {}).then(unwrap),
    onSuccess: after(t('counts.toast.rejected')),
  });
  // Failures are told inside the dialog that asked (approve, or reject with its reason box).
  const approveError = approve.error ? parseServerError(approve.error) : null;
  const rejectError = reject.error ? parseServerError(reject.error, { fieldNames: ['reason'] }) : null;
  const say = (m) => messageText(t, m);
  const changedLater = Number(approve.data?.changedSinceSubmit) || 0;

  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Total label={t('counts.review.counted')} value={`${s.countedCount} / ${s.total}`} />
        <Total label={t('counts.review.withDifference')} value={String(s.differenceCount)} tone={s.differenceCount ? 'text-warning' : 'text-success'} />
        <Total
          label={t('counts.review.extraMissing')}
          value={`+${formatQty(s.extraQty)} / −${formatQty(s.missingQty)}`}
        />
        {showValue && (
          <Total
            label={t('counts.review.netValue')}
            value={`${s.netValue > 0 ? '+' : s.netValue < 0 ? '−' : ''}${fmtCurr(Math.abs(s.netValue), 0)}`}
            tone={diffTone(s.netValue)}
          />
        )}
      </dl>

      {count.status === 'rejected' && count.rejectionReason && (
        <p className="rounded-md bg-danger/10 p-3 text-body-sm text-danger">
          {t('adjustments.list.rejectedBecause', { reason: count.rejectionReason })}
        </p>
      )}
      {count.status === 'approved' && (
        <p className="rounded-md bg-success/10 p-3 text-body-sm text-success">{t('counts.review.approvedNote')}</p>
      )}
      {changedLater > 0 && (
        <p role="status" data-testid="count-changed" className="ds-name rounded-md bg-warning/10 p-3 text-body-sm text-warning">
          {t('counts.review.changedSinceSubmit', { count: changedLater })}
        </p>
      )}
      {s.againCount > 0 && (
        <p data-testid="count-again-note" className="ds-name rounded-md bg-warning/10 p-3 text-body-sm text-warning">
          {t('counts.review.countAgainNote', { count: s.againCount })}
        </p>
      )}

      <QuickFilter
        label={t('stock.filters.show')}
        value={show}
        onChange={setShow}
        options={[
          { value: 'diff', label: t('counts.review.onlyDifferences'), count: s.differenceCount },
          { value: 'counted', label: t('counts.review.onlyCounted'), count: s.countedCount },
          ...(s.againCount ? [{ value: 'again', label: t('counts.review.onlyAgain'), count: s.againCount }] : []),
          { value: 'all', label: t('counts.sheet.all'), count: s.total },
        ]}
      />

      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <p className="p-6 text-center text-body-sm text-muted">
            {show === 'diff' ? t('counts.review.noDifferences') : t('counts.sheet.noMatch')}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-body-sm">
              <thead className="border-b border-border bg-surface text-caption font-semibold text-muted">
                <tr>
                  <th scope="col" className="px-3 py-2 text-start">{t('stock.table.product')}</th>
                  <th scope="col" className="px-3 py-2 text-end">{t('counts.review.expected')}</th>
                  <th scope="col" className="px-3 py-2 text-end">{t('counts.review.countedCol')}</th>
                  <th scope="col" className="px-3 py-2 text-end">{t('counts.review.difference')}</th>
                  {showValue && <th scope="col" className="hidden px-3 py-2 text-end sm:table-cell">{t('transfers.detail.value')}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => (
                  <Fragment key={r.itemId}>
                    <tr>
                      <td className="px-3 py-2 text-fg">{r.itemName}</td>
                      <td className="money px-3 py-2 text-end text-muted">{r.expected === null ? '—' : formatQty(r.expected)}</td>
                      <td className="money px-3 py-2 text-end text-fg">
                        {r.counted === null ? <span className="text-muted">{t('counts.review.notCounted')}</span> : formatQty(r.counted)}
                      </td>
                      <td className={cn('money px-3 py-2 text-end font-semibold', diffTone(r.difference))}>
                        {r.difference === null ? '—' : r.difference === 0 ? t('counts.review.match') : formatQty(r.difference, { sign: true })}
                      </td>
                      {showValue && (
                        <td className={cn('money hidden px-3 py-2 text-end sm:table-cell', diffTone(r.value))}>
                          {r.value ? `${r.value > 0 ? '+' : '−'}${fmtCurr(Math.abs(r.value), 0)}` : '—'}
                        </td>
                      )}
                    </tr>
                    {/* Notes get the full width: the product column is narrow on a phone */}
                    {(r.countAgain || r.moved !== 0) && (
                      <tr className="!border-t-0" data-testid={`count-notes-${r.itemId}`}>
                        <td colSpan={showValue ? 5 : 4} className="px-3 pb-2">
                          {r.countAgain && (
                            <p className="ds-name text-caption font-medium text-warning">{t('counts.review.countAgain')}</p>
                          )}
                          <MovedNote row={r} approved={count.status === 'approved'} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {canApprove && count.status === 'submitted' && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setApproveOpen(true)}>{t('counts.actions.approve')}</Button>
          <Button variant="secondary" onClick={() => setRejectOpen(true)}>
            {t('adjustments.actions.reject')}
          </Button>
        </div>
      )}

      <ConfirmDialog
        open={approveOpen}
        onOpenChange={(o) => {
          setApproveOpen(o);
          if (!o) approve.reset();
        }}
        title={t('counts.approve.title')}
        description={t('counts.approve.description', { count: s.differenceCount })}
        confirmLabel={t('counts.actions.approve')}
        variant="primary"
        loading={approve.isPending}
        error={say(approveError?.formError)}
        onConfirm={() => !approve.isPending && approve.mutate()}
      />
      <ConfirmDialog
        open={rejectOpen}
        onOpenChange={(o) => {
          setRejectOpen(o);
          if (!o) reject.reset();
        }}
        title={t('counts.reject.title')}
        description={t('counts.reject.description')}
        reasonLabel={t('adjustments.reject.reason')}
        confirmLabel={t('adjustments.actions.reject')}
        loading={reject.isPending}
        error={say(rejectError?.formError)}
        reasonError={say(rejectError?.fieldErrors.reason)}
        onConfirm={(reason) => !reject.isPending && reject.mutate(reason)}
      />
    </div>
  );
}
