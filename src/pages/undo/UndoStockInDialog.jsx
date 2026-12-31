import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, Dialog, DialogContent, DialogFooter, FormError, Skeleton, Textarea } from '../../design-system';
import { ALREADY_SAVED, StillNeeded, messageText, useForm, useSaveOnce } from '../../forms';
import { checkStockInReverse, reverseStockIn } from '../../services/stockService';
import { useMoney } from '../dayclose/useMoney';
import { noticeIfSavedLate } from '../dayclose/afterCloseNotice';
import { isolate } from '../dayclose/closeShare';
import { formatQty, unwrap } from '../stock/stockShared';
import QtyInput from '../stock/parts/QtyInput';
import { balanceKind } from '../suppliers/supplierUtils';
import { refreshAfterStockUndo } from './undoQueries';
import { REASON_MAX, blockedMessage, quantityRule, reasonRule, undoErrorKey } from './undoRules';

/** The unit, for the whole-number rule: not when a part of a piece is left, or that could never be taken back. */
const wholeUnit = (check) => (Number.isInteger(Number(check.left)) ? check.unit : undefined);

/** What came in, what is left and what it cost. */
function Facts({ check }) {
  const { t } = useTranslation();
  const money = useMoney();
  const qty = (n) => `${formatQty(n)} ${check.unit ?? ''}`.trim();
  const rows = [
    ['received', qty(check.received)],
    ['sold', qty(check.sold)], // everything that left another way: also moved or corrected
    ...(Number(check.takenBack) > 0 ? [['takenBack', qty(check.takenBack)]] : []),
    ['left', qty(check.left)],
    ['cost', money(check.costPrice)],
    ...(check.supplier ? [['supplier', check.supplier.name]] : []),
    ...(Number(check.paidAtStockIn) > 0 ? [['paid', money(check.paidAtStockIn)]] : []),
  ];
  return (
    <div data-testid="undo-stock-facts">
      <p className="font-semibold text-fg">{check.itemName}</p>
      <dl className="mt-1 divide-y divide-border border-y border-border">
        {rows.map(([key, value]) => (
          <div key={key} className="flex items-center justify-between gap-3 py-2 text-body-sm">
            <dt className="text-muted">{t(`undo.stock.facts.${key}`)}</dt>
            <dd className="money text-end font-semibold text-fg">
              <bdi>{value}</bdi>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** What this quantity changes: the stock, and what the shop owes the supplier. */
function Outcome({ check, quantity }) {
  const { t } = useTranslation();
  const money = useMoney();
  const n = Number(quantity);
  if (quantityRule(check.left, wholeUnit(check))(quantity)) return null;
  const all = n === Number(check.left) && check.value != null;
  const value = all ? Number(check.value) : Math.round(n * (Number(check.costPrice) || 0) * 100) / 100;
  const after = Math.round(((Number(check.supplierBalance) || 0) - value) * 100) / 100;
  return (
    <div className="rounded-md bg-fg/5 p-3 text-body-sm text-fg" data-testid="undo-stock-outcome">
      <p className="font-semibold">
        {t('undo.stock.willTake', { qty: isolate(`${formatQty(n)} ${check.unit ?? ''}`.trim()), value: isolate(money(value)) })}
      </p>
      {check.supplier && (
        <p className="mt-1">
          {t(`undo.stock.supplierAfter.${balanceKind(after)}`, { name: check.supplier.name, amount: isolate(money(Math.abs(after))) })}
        </p>
      )}
    </div>
  );
}

function UndoStockInForm({ batchId, check, onClose, onOutOfDate }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const reload = () => refreshAfterStockUndo(qc);
  const once = useSaveOnce({ refresh: reload });
  const { field, handleSubmit, values, formError, formErrorRef, missingOf, submitting } = useForm({
    initialValues: { quantity: String(check.left), reason: '' },
    validate: { quantity: quantityRule(check.left, wholeUnit(check)), reason: reasonRule },
    onSubmit: async ({ quantity, reason }, { setFormError }) => {
      let res;
      try {
        res = await once.send((key) => reverseStockIn(batchId, { quantity: Number(quantity), reason: reason.trim() }, key));
      } catch (err) {
        const key = undoErrorKey(err, 'stock');
        if (!key) throw err;
        setFormError(key);
        onOutOfDate();
        return;
      }
      onClose();
      if (res === ALREADY_SAVED) {
        toast.success(t('undo.stock.already'));
      } else {
        const reversal = res?.data?.data?.reversal;
        toast.success(t('undo.stock.done', { qty: isolate(formatQty(reversal?.quantity ?? quantity)), name: check.itemName }));
        noticeIfSavedLate(reversal);
      }
      reload();
    },
  });

  const missing = missingOf({ quantity: t('undo.stock.quantity'), reason: t('undo.reason') });
  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <Facts check={check} />
      <QtyInput
        label={t('undo.stock.quantity')}
        hint={t('undo.stock.quantityHint', { left: formatQty(check.left) })}
        required
        unit={wholeUnit(check)}
        {...field('quantity')}
      />
      <Outcome check={check} quantity={values.quantity} />
      <ul className="list-disc space-y-1 ps-5 text-body-sm text-fg">
        <li>{t('undo.stock.onlyLeft')}</li>
        <li>{check.supplier ? t('undo.stock.noCashSupplier', { name: check.supplier.name }) : t('undo.stock.noCash')}</li>
        <li>{t('undo.stock.prices')}</li>
      </ul>
      <Textarea label={t('undo.reason')} hint={t('undo.stock.reasonHint')} required maxLength={REASON_MAX} {...field('reason')} />
      {/* A stock count may already have removed the extra goods: then an undo takes real ones */}
      {Number(check.sold) > 0 && (
        <div className="rounded-md border border-warning/40 bg-warning/10 p-3 text-body-sm text-fg" role="note" data-testid="undo-stock-warning">
          <p className="font-semibold">{t('undo.stock.gone', { qty: isolate(`${formatQty(check.sold)} ${check.unit ?? ''}`.trim()) })}</p>
          <p className="mt-1">{t('undo.stock.checkShelf')}</p>
        </div>
      )}
      <FormError ref={formErrorRef} message={formError} />
      <DialogFooter>
        <StillNeeded names={missing} />
        <Button variant="secondary" onClick={onClose} disabled={submitting}>
          {t('undo.back')}
        </Button>
        <Button type="submit" variant="danger" loading={submitting} disabled={missing.length > 0}>
          {t('undo.stock.confirm')}
        </Button>
      </DialogFooter>
    </form>
  );
}

function UndoStockInPanel({ batchId, onClose }) {
  const { t } = useTranslation();
  const q = useQuery({
    queryKey: ['stock', 'reverse-check', batchId],
    queryFn: () => checkStockInReverse(batchId).then(unwrap),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  if (q.isLoading) return <Skeleton className="h-48 w-full" />;
  const check = q.data;
  if (!check) {
    const key = undoErrorKey(q.error, 'stock');
    return <FormError message={t(key ?? 'stock.errors.load')} onRetry={key ? undefined : () => q.refetch()} />;
  }
  const open = check.canReverse && Number(check.left) > 0;
  if (open) return <UndoStockInForm batchId={batchId} check={check} onClose={onClose} onOutOfDate={() => q.refetch()} />;
  return (
    <div className="flex flex-col gap-4">
      <Facts check={check} />
      <p className="rounded-md bg-warning/10 p-3 text-body-sm text-fg" role="status">
        {messageText(t, blockedMessage(check))}
      </p>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          {t('undo.back')}
        </Button>
      </DialogFooter>
    </div>
  );
}

/** Takes back a stock in that was typed wrong (owner only). batchId: the lot; null = closed. */
export default function UndoStockInDialog({ batchId, onClose }) {
  const { t } = useTranslation();
  return (
    <Dialog open={Boolean(batchId)} onOpenChange={(o) => !o && onClose()}>
      {batchId && (
        <DialogContent title={t('undo.stock.title')}>
          <UndoStockInPanel key={batchId} batchId={batchId} onClose={onClose} />
        </DialogContent>
      )}
    </Dialog>
  );
}
