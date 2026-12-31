import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, Dialog, DialogContent, DialogFooter, FormError, Skeleton, Textarea } from '../../design-system';
import { ALREADY_SAVED, StillNeeded, messageText, useForm, useSaveOnce } from '../../forms';
import { reversePurchase } from '../../services/purchaseService';
import { useMoney } from '../dayclose/useMoney';
import { isolate } from '../dayclose/closeShare';
import { formatQty, unwrap } from '../stock/stockShared';
import { balanceKind } from '../suppliers/supplierUtils';
import { refreshAfterBillUndo, undoCheckQuery } from './purchaseQueries';
import { UNDO_REASON_MAX, balanceAfterUndo, blockedMessage, isolateAuto, undoErrorKey } from './purchaseRules';

const reasonRule = (value) => (String(value ?? '').trim().length < 3 ? 'bills.undo.reasonShort' : undefined);

/** What will be taken out of the stock, and what the shop owes the supplier after it. */
function Outcome({ check, supplier }) {
  const { t } = useTranslation();
  const money = useMoney();
  const lines = check.lines ?? [];
  const after = balanceAfterUndo(check);
  return (
    <div className="rounded-md bg-fg/5 p-3 text-body-sm text-fg" data-testid="undo-bill-outcome">
      <p className="font-semibold">
        {t('bills.undo.willTake', { count: lines.filter((l) => Number(l.left) > 0).length, value: isolate(money(check.value)) })}
      </p>
      {supplier && (
        <p className="mt-1">
          {t(`bills.undo.after.${balanceKind(after)}`, { name: isolateAuto(supplier.name), amount: isolate(money(Math.abs(after))) })}
        </p>
      )}
      <ul className="mt-2 max-h-40 divide-y divide-border overflow-y-auto border-t border-border" tabIndex={0} aria-label={t('bills.detail.products')}>
        {lines.map((l, i) => (
          <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5">
            <span className="min-w-0 break-words font-medium">{l.name}</span>
            <span className="text-caption text-muted">
              {Number(l.left) > 0
                ? t('bills.undo.takes', { left: isolate(formatQty(l.left)), received: isolate(formatQty(l.received)) })
                : t('bills.undo.nothing')}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function UndoForm({ bill, check, onClose }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const money = useMoney();
  const reload = () => refreshAfterBillUndo(qc);
  const once = useSaveOnce({ refresh: reload });
  const supplier = bill.supplier;
  const paid = Number(check.paidAmount ?? bill.paid) || 0;
  const sold = (check.lines ?? []).filter((l) => Number(l.sold) > 0).length;
  const { field, handleSubmit, formError, formErrorRef, missingOf, submitting } = useForm({
    initialValues: { reason: '' },
    validate: { reason: reasonRule },
    onSubmit: async ({ reason }, { setFormError }) => {
      let res;
      try {
        res = await once.send((key) => reversePurchase(bill.id, { reason: reason.trim() }, key));
      } catch (err) {
        const key = undoErrorKey(err);
        if (!key) throw err;
        setFormError(key);
        reload(); // what is left has changed: check again, and show the bill as it is now
        return;
      }
      onClose();
      // Same key, another reason: an earlier try whose answer was lost did it
      if (res === ALREADY_SAVED) toast.success(t('bills.undo.already'));
      else toast.success(t('bills.undo.done', { amount: isolate(money(unwrap(res)?.reversed?.value ?? check.value)) }));
      reload();
    },
  });

  let cash = t('bills.undo.noCash');
  if (supplier) {
    cash = paid > 0 ? t('bills.undo.noCashSupplier', { name: isolateAuto(supplier.name), amount: isolate(money(paid)) }) : t('bills.undo.noCashUnpaid');
  }

  const missing = missingOf({ reason: t('bills.undo.reason') });
  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <Outcome check={check} supplier={supplier} />
      <ul className="list-disc space-y-1 ps-5 text-body-sm text-fg">
        <li>{t('bills.undo.onlyLeft')}</li>
        <li>{cash}</li>
        <li>{t('bills.undo.prices')}</li>
      </ul>
      {/* A stock count may already have removed the extra goods: then an undo takes real ones */}
      {sold > 0 && (
        <div className="rounded-md border border-warning/40 bg-warning/10 p-3 text-body-sm text-fg" role="note" data-testid="undo-bill-warning">
          <p className="font-semibold">{t('bills.undo.gone', { count: sold })}</p>
          <p className="mt-1">{t('bills.undo.checkShelf')}</p>
        </div>
      )}
      <Textarea label={t('bills.undo.reason')} hint={t('bills.undo.reasonHint')} required maxLength={UNDO_REASON_MAX} {...field('reason')} />
      <FormError ref={formErrorRef} message={formError} />
      <DialogFooter>
        <StillNeeded names={missing} />
        <Button variant="secondary" onClick={onClose} disabled={submitting}>
          {t('bills.undo.back')}
        </Button>
        <Button type="submit" variant="danger" loading={submitting} disabled={missing.length > 0}>
          {t('bills.undo.confirm')}
        </Button>
      </DialogFooter>
    </form>
  );
}

function UndoPanel({ bill, onClose }) {
  const { t } = useTranslation();
  const q = useQuery(undoCheckQuery(bill.id));
  if (q.isLoading) return <Skeleton className="h-48 w-full" />;
  const check = q.data;
  if (!check) {
    const key = undoErrorKey(q.error);
    return <FormError message={t(key ?? 'stock.errors.load')} onRetry={key ? undefined : () => q.refetch()} />;
  }
  if (check.canReverse) return <UndoForm bill={bill} check={check} onClose={onClose} />;
  return (
    <div className="flex flex-col gap-4">
      <p className="rounded-md bg-warning/10 p-3 text-body-sm text-fg" role="status">
        {messageText(t, blockedMessage(check))}
      </p>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          {t('bills.undo.back')}
        </Button>
      </DialogFooter>
    </div>
  );
}

/** Takes back everything that is left of a bill (owner only), after checking with the server what that is. */
export default function UndoBillDialog({ bill, open, onOpenChange }) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && (
        <DialogContent title={t('bills.undo.title')}>
          <UndoPanel bill={bill} onClose={() => onOpenChange(false)} />
        </DialogContent>
      )}
    </Dialog>
  );
}
