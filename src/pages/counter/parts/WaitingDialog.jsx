import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Badge, Button, Dialog, DialogContent, DialogFooter, FormError } from '../../../design-system';
import { useAuth } from '../../../context/AuthContext';
import { useCurrency } from '../../../utils/currency';
import { howMuch } from '../../../utils/saleLine';
import { formatDateTime } from '../../stock/stockShared';
import ConfirmDialog from '../../stock/parts/ConfirmDialog';
import { canDiscardQueued } from '../cartMath';
import { useSaleSync } from '../offline/saleSyncContext';
import { bySeller, othersInShop } from '../unsentSales';

function QueuedRow({ entry, onRetry, onDiscard, canDiscard }) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const r = entry.receipt ?? {};
  const attention = entry.status === 'attention';
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-body-sm font-semibold text-fg">
            {formatDateTime(entry.soldAt, i18n.language)}
            {entry.branchName ? <span className="font-normal text-muted"> · {entry.branchName}</span> : null}
          </p>
          <p className="truncate text-caption text-muted">
            {(r.lineItems ?? []).map((l) => `${l.itemName} × ${howMuch(l, t)}`).join(', ')}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="money text-body-sm font-bold text-fg">{fmtCurr(r.totalAmount ?? 0)}</span>
          <Badge variant={attention ? 'danger' : 'info'}>
            {attention ? t('counter.queue.needsAttention') : t('counter.queue.waiting')}
          </Badge>
        </div>
      </div>
      {entry.lastError && (
        <p className={attention ? 'text-caption font-medium text-danger' : 'text-caption text-muted'}>
          {attention ? entry.lastError : t('counter.queue.lastTry', { message: entry.lastError })}
        </p>
      )}
      {attention && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => onRetry(entry)}>
            {t('counter.queue.retry')}
          </Button>
          {canDiscard && (
            <Button size="sm" variant="ghost" className="text-danger" onClick={() => onDiscard(entry)}>
              {t('counter.queue.discard')}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

/**
 * Sales other people of this shop made here. Says whose they are and that this
 * person has to sign in; no products or amounts.
 */
function OtherPeople({ people }) {
  const { t, i18n } = useTranslation();
  return (
    <section className="mt-3 rounded-md bg-fg/5 p-3" data-testid="others-list">
      <h3 className="text-body-sm font-semibold text-fg">{t('counter.queue.othersTitle')}</h3>
      <p className="mt-0.5 text-caption text-muted">{t('counter.queue.othersHelp')}</p>
      <ul className="mt-2 flex flex-col gap-2">
        {people.map((p) => (
          <li key={p.userId} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <div className="min-w-0">
              <p className="break-words text-body-sm font-semibold text-fg">
                <bdi>{p.name || t('counter.queue.someoneElse')}</bdi>
                {p.branches.length > 0 && <span className="font-normal text-muted"> · {p.branches.join(' · ')}</span>}
              </p>
              <p className="text-caption text-muted">
                {t('counter.queue.othersCount', { count: p.count, time: formatDateTime(p.since, i18n.language) })}
              </p>
            </div>
            {p.attention > 0 && <Badge variant="danger">{t('counter.status.attention', { count: p.attention })}</Badge>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Sales made at this counter that the server has not confirmed yet.
 * stillOffline: the last "Send now" could not reach the server; shown inside
 * the dialog (the top bar's own "Send now" sets it too and opens the dialog).
 */
export default function WaitingDialog({ open, onOpenChange, online, stillOffline = false, onStillOffline }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { queue, others, syncing, sendNow, retry, discard } = useSaleSync();
  const people = bySeller(othersInShop(others, user));
  const [toDiscard, setToDiscard] = useState(null);

  const send = async () => {
    onStillOffline?.(false);
    const res = await sendNow();
    if (res?.sent?.length) toast.success(t('counter.queue.sent', { count: res.sent.length }));
    else if (res?.stopped) onStillOffline?.(true);
  };

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          if (!o) onStillOffline?.(false);
          onOpenChange(o);
        }}
      >
        <DialogContent title={t('counter.queue.title')} description={t('counter.queue.help')}>
          {queue.length === 0 ? (
            <p className="py-4 text-center text-body-sm text-muted">{t(people.length ? 'counter.queue.emptyMine' : 'counter.queue.empty')}</p>
          ) : (
            <ul className="divide-y divide-border" data-testid="waiting-list">
              {queue.map((e) => (
                <QueuedRow
                  key={e.key}
                  entry={e}
                  canDiscard={canDiscardQueued(user)}
                  onRetry={(entry) => retry(entry.key)}
                  onDiscard={setToDiscard}
                />
              ))}
            </ul>
          )}
          {people.length > 0 && <OtherPeople people={people} />}
          {stillOffline && (
            <div className="mt-3" data-testid="still-offline">
              <FormError message={t('counter.queue.stillOffline')} />
            </div>
          )}
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => {
                onStillOffline?.(false);
                onOpenChange(false);
              }}
            >
              {t('common.close')}
            </Button>
            <Button onClick={send} loading={syncing} disabled={!queue.length}>
              {online ? t('counter.queue.sendNow') : t('counter.queue.tryNow')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={Boolean(toDiscard)}
        onOpenChange={(o) => !o && setToDiscard(null)}
        title={t('counter.queue.discardTitle')}
        description={t('counter.queue.discardHelp')}
        confirmLabel={t('counter.queue.discardConfirm')}
        onConfirm={async () => {
          await discard(toDiscard.key);
          setToDiscard(null);
          toast.success(t('counter.queue.discarded'));
        }}
      />
    </>
  );
}
