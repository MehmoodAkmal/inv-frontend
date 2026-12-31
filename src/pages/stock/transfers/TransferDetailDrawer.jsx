import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, DialogFooter, Drawer, DrawerContent, Skeleton, cn } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import { getTransferById } from '../../../services/transferService';
import { formatDateTime, formatQty, unwrap } from '../stockShared';
import StatusBadge from '../parts/StatusBadge';
import TransferRoute from './TransferRoute';

const personName = (p) => (p ? [p.firstName, p.lastName].filter(Boolean).join(' ') : '');

function Step({ label, when, who, note, lang }) {
  if (!when) return null;
  return (
    <li className="py-2">
      <p className="text-body-sm font-medium text-fg">{label}</p>
      <p className="text-caption text-muted">
        {formatDateTime(when, lang)}
        {who ? ` · ${who}` : ''}
      </p>
      {note && <p className="mt-1 text-body-sm text-fg">“{note}”</p>}
    </li>
  );
}

/** One transfer: what was sent, what arrived, and who did what. */
export default function TransferDetailDrawer({ transferId, branches, showValue, rightsFor, onReceive, onCancel, onOpenChange }) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const open = Boolean(transferId);
  const q = useQuery({
    queryKey: ['transfer', transferId],
    queryFn: () => getTransferById(transferId).then(unwrap),
    enabled: open,
  });
  const tr = q.data;
  const rights = tr ? rightsFor(tr) : {};
  const done = tr?.status === 'received';

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent title={tr ? t('transfers.detail.title', { number: tr.transferNumber }) : t('transfers.detail.loading')} className="w-[min(32rem,100vw)]">
        {q.isLoading ? (
          <div className="space-y-3 px-4">
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : q.isError ? (
          <p className="px-4 text-body-sm text-danger">{t('stock.errors.load')}</p>
        ) : tr ? (
          <div className="flex flex-col gap-4 px-4 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <TransferRoute transfer={tr} branches={branches} className="text-body-sm font-medium text-fg" />
              <StatusBadge kind="transfer" status={tr.status} />
            </div>

            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full text-body-sm">
                <thead className="bg-surface text-caption text-muted">
                  <tr>
                    <th scope="col" className="px-3 py-2 text-start font-semibold">{t('stock.table.product')}</th>
                    <th scope="col" className="px-3 py-2 text-end font-semibold">{t('transfers.detail.sent')}</th>
                    {done && <th scope="col" className="px-3 py-2 text-end font-semibold">{t('transfers.detail.arrived')}</th>}
                    {done && <th scope="col" className="px-3 py-2 text-end font-semibold">{t('transfers.detail.short')}</th>}
                    {showValue && <th scope="col" className="px-3 py-2 text-end font-semibold">{t('transfers.detail.value')}</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(tr.items ?? []).map((l) => (
                    <tr key={l._id ?? l.itemId}>
                      <td className="px-3 py-2 text-fg">{l.itemName}</td>
                      <td className="money px-3 py-2 text-end">{formatQty(l.quantity)}</td>
                      {done && <td className="money px-3 py-2 text-end">{formatQty(l.receivedQuantity)}</td>}
                      {done && (
                        <td className={cn('money px-3 py-2 text-end', l.shortfallQuantity > 0 ? 'font-semibold text-danger' : 'text-muted')}>
                          {formatQty(l.shortfallQuantity)}
                        </td>
                      )}
                      {showValue && <td className="money px-3 py-2 text-end">{fmtCurr(l.costValue, 0)}</td>}
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-border font-semibold">
                  <tr>
                    <td className="px-3 py-2">{t('stock.table.total')}</td>
                    <td className="money px-3 py-2 text-end">{formatQty(tr.totalQuantity)}</td>
                    {done && <td className="money px-3 py-2 text-end">{formatQty(tr.totalReceivedQuantity)}</td>}
                    {done && (
                      <td className={cn('money px-3 py-2 text-end', tr.totalShortfallQuantity > 0 && 'text-danger')}>
                        {formatQty(tr.totalShortfallQuantity)}
                      </td>
                    )}
                    {showValue && <td className="money px-3 py-2 text-end">{fmtCurr(tr.totalValue, 0)}</td>}
                  </tr>
                </tfoot>
              </table>
            </div>
            {done && showValue && tr.totalShortfallValue > 0 && (
              <p className="rounded-md bg-danger/10 p-3 text-body-sm text-danger">
                {t('transfers.detail.shortValue', { value: fmtCurr(tr.totalShortfallValue, 0) })}
              </p>
            )}

            <ul className="divide-y divide-border">
              <Step label={t('transfers.detail.sentStep')} when={tr.sentAt} who={personName(tr.sentBy)} note={tr.note} lang={i18n.language} />
              <Step label={t('transfers.detail.receivedStep')} when={tr.receivedAt} who={personName(tr.receivedBy)} note={tr.receiveNote} lang={i18n.language} />
              <Step label={t('transfers.detail.cancelledStep')} when={tr.cancelledAt} who={personName(tr.cancelledBy)} note={tr.cancelReason} lang={i18n.language} />
            </ul>

            {(rights.canReceive || rights.canCancel) && (
              <DialogFooter className="-mx-4 px-4">
                {rights.canReceive && <Button onClick={() => onReceive(tr)}>{t('transfers.actions.receive')}</Button>}
                {rights.canCancel && (
                  <Button variant="secondary" onClick={() => onCancel(tr)}>
                    {t('transfers.actions.cancel')}
                  </Button>
                )}
              </DialogFooter>
            )}
          </div>
        ) : null}
      </DrawerContent>
    </Drawer>
  );
}
