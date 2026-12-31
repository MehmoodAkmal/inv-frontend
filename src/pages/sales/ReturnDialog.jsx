import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, Checkbox, Dialog, DialogContent, DialogFooter, FormError, Select, Textarea, cn } from '../../design-system';
import { ALREADY_SAVED, AlreadySaved, parseServerError, useSaveOnce } from '../../forms';
import { useCurrency } from '../../utils/currency';
import { packCountText, unitCountText } from '../../utils/packs';
import { soldInPacks, soldText } from '../../utils/saleLine';
import { qtyDecimals } from '../../utils/quantity';
import { isWeighed } from '../../utils/weight';
import { createSaleReturn } from '../../services/saleService';
import { toQty, unwrap } from '../stock/stockShared';
import NumberInput from '../stock/parts/NumberInput';
import { refundFor, returnableItems, settlementFor } from './returnUtils';
import { refreshAfterSale } from '../../utils/salesChanged';
import { noticeIfSavedLate } from '../dayclose/afterCloseNotice';
import { accountField } from '../../services/moneyAccountService';
import { useAuth } from '../../context/AuthContext';
import { returnSlip } from '../slips/slip';
import { SlipPanel } from '../slips/Slip';
import MoneyAccountPicker from '../accounts/MoneyAccountPicker';

// Stored on the return in English (a record), shown translated.
const REASONS = { damaged: 'Damaged', wrongItem: 'Wrong item', notNeeded: 'Not needed', expired: 'Expired', other: 'Other' };
// Server error keys ('items.0.quantity' lands on 'items') → where they show.
const SERVER_FIELDS = ['items', 'reason', 'note', 'refundAccountId'];
// Goods returned for these reasons are not fit to sell again: the box starts unticked
const LOSS_REASONS = ['damaged', 'expired'];
const NO_SERVER_ERROR = { fieldErrors: {}, formError: null };

/** "0.25 kg", never "250 g": the box below is typed in kg. Pieces, and an unknown unit, stay the plain number. */
const inUnit = (n, unit, t) => (isWeighed(unit) ? unitCountText(n, unit, t) : n);

/** A bag comes back in kg: "1 bag = 50. Write the loose quantity." */
const packHint = (line, t) =>
  t('returns.packHint', {
    pack: packCountText(1, line.packName ?? 'bag', t),
    size: unitCountText(line.packSize ?? line.quantity / line.packs, line.itemId?.unit, t),
  });

function ReturnForm({ sale, onDone, onRefresh, onCancel }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const qc = useQueryClient();
  const [qty, setQty] = useState({});
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  // null = the person has not touched the box: it follows the reason
  const [restockPick, setRestockPick] = useState(null);
  const restock = restockPick ?? !LOSS_REASONS.includes(reason);
  const [refundAccount, setRefundAccount] = useState(''); // '' = the branch's drawer
  const [tried, setTried] = useState(false);
  const [serverError, setServerError] = useState(NO_SERVER_ERROR);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['sale', sale._id] });
    refreshAfterSale(qc);
  };
  // One key as long as the form is open, also when a quantity changes
  const once = useSaveOnce({
    refresh: () => {
      refresh();
      onRefresh?.();
    },
  });
  const sending = useRef(false); // a second tap before the button turns off
  // A message from parseServerError: an i18n key (server text as fallback) or the server's text
  const say = (m) => (!m ? undefined : m.key ? t(m.key, { ...m.values, defaultValue: m.text }) : m.text);

  const items = returnableItems(sale);
  const parsed = Object.fromEntries(Object.entries(qty).map(([k, v]) => [k, toQty(v) ?? 0]));
  const overMax = items.filter((i) => (parsed[i.key] ?? 0) > i.max);
  const chosen = items.filter((i) => (parsed[i.key] ?? 0) > 0);
  const money = refundFor(sale, parsed);
  const settle = settlementFor(sale, money.refund);
  const customerName = sale.customerId?.name ?? t('returns.theCustomer');
  const saleBranchId = String(sale.branchId?._id ?? sale.branchId ?? '');
  // Cash goes back to the customer: say where it came from (a credit sale lowers the balance instead)
  const cashBack = settle.kind === 'cash' && money.refund > 0;

  const mutation = useMutation({
    mutationFn: (body) => once.send((key) => createSaleReturn(sale._id, body, key).then(unwrap)),
    onSuccess: (ret) => {
      if (ret === ALREADY_SAVED) return; // <AlreadySaved> asks what to do
      toast.success(t('returns.toast.done', { amount: fmtCurr(ret?.totalRefund ?? money.refund, 0) }));
      noticeIfSavedLate(ret);
      refresh();
      onDone(ret);
    },
    // Shown in the form, under the field it is about or above the buttons
    onError: (e) => setServerError(parseServerError(e, { fieldNames: SERVER_FIELDS })),
    onSettled: () => {
      sending.current = false;
    },
  });

  const edit = (fn) => (...a) => {
    setServerError(NO_SERVER_ERROR);
    fn(...a);
  };

  const submit = (e) => {
    e?.preventDefault();
    if (mutation.isPending || sending.current) return;
    setTried(true);
    setServerError(NO_SERVER_ERROR);
    if (!chosen.length || overMax.length) return;
    sending.current = true;
    mutation.mutate({
      items: chosen.map((i) => ({ itemId: i.itemId, quantity: parsed[i.key], ...(i.saleLineId ? { saleLineId: i.saleLineId } : {}) })),
      ...(reason ? { reason: REASONS[reason], reasonCode: reason } : {}),
      restock,
      ...(note.trim() ? { note: note.trim() } : {}),
      ...accountField('refundAccountId', cashBack ? refundAccount : ''),
    });
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <p className="text-body-sm text-muted">{t('returns.help')}</p>
      <ul className="flex flex-col gap-2">
        {items.map((i) => {
          const over = (parsed[i.key] ?? 0) > i.max;
          return (
            <li key={i.key} className="rounded-md border border-border p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="text-body-sm font-semibold text-fg">
                  {i.itemName}
                  {i.line && <bdi className="block text-caption font-normal text-muted">{soldText(i.line, t)}</bdi>}
                </p>
                <p className="money shrink-0 text-caption text-muted">{i.line ? fmtCurr(i.line.lineTotal) : fmtCurr(i.price, 0)}</p>
              </div>
              <p className="text-caption text-muted">
                {t('returns.soldReturned', { sold: inUnit(i.sold, i.unit, t), returned: inUnit(i.returned, i.unit, t) })}
              </p>
              {i.max > 0 ? (
                <NumberInput
                  className="mt-2"
                  label={t('returns.quantity', { max: inUnit(i.max, i.unit, t) })}
                  value={qty[i.key] ?? ''}
                  decimals={qtyDecimals(i.unit ?? 'kg')}
                  onChange={edit((v) => setQty((q) => ({ ...q, [i.key]: v })))}
                  max={i.max}
                  hint={i.line && soldInPacks(i.line) ? packHint(i.line, t) : undefined}
                  error={over ? t('returns.tooMany', { max: inUnit(i.max, i.unit, t) }) : undefined}
                />
              ) : (
                <p className="mt-1 text-caption font-medium text-muted">{t('returns.allBack')}</p>
              )}
            </li>
          );
        })}
      </ul>
      {tried && !chosen.length ? (
        <p className="text-caption font-medium text-danger" role="alert">{t('returns.pickSomething')}</p>
      ) : (
        serverError.fieldErrors.items && (
          <p className="text-caption font-medium text-danger" role="alert">{say(serverError.fieldErrors.items)}</p>
        )
      )}

      <Select
        label={t('returns.reason')}
        value={reason}
        onValueChange={edit((v) => {
          setReason(v);
          setRestockPick(null);
        })}
        placeholder={t('returns.chooseReason')}
        options={Object.keys(REASONS).map((k) => ({ value: k, label: t(`returns.reasons.${k}`) }))}
        error={say(serverError.fieldErrors.reason)}
      />
      <Checkbox
        label={t('returns.restock')}
        hint={restock ? t('returns.restockHintOn') : t('returns.restockHint')}
        checked={restock}
        onChange={edit(setRestockPick)}
      />
      <Textarea
        label={t('returns.note')}
        value={note}
        onChange={edit((e) => setNote(e.target.value))}
        maxLength={500}
        error={say(serverError.fieldErrors.note)}
      />

      <div className="rounded-md bg-primary/10 p-3 text-body-sm" aria-live="polite">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-fg">{t('returns.refund')}</span>
          <span className="money text-title-sm font-bold text-fg">{fmtCurr(money.refund)}</span>
        </div>
        {money.discountShare > 0 && (
          <p className="text-caption text-muted">
            {t('returns.discountShare', { gross: fmtCurr(money.gross), discount: fmtCurr(money.discountShare) })}
          </p>
        )}
        {money.refund > 0 && (
          <p className={cn('mt-1 text-body-sm', settle.kind === 'credit' ? 'text-info' : 'text-fg')}>
            {settle.kind === 'credit'
              ? t('returns.lowersBalance', { name: customerName, amount: fmtCurr(money.refund) })
              : t('returns.giveCash', { amount: fmtCurr(money.refund) })}
          </p>
        )}
      </div>

      {cashBack && (
        <MoneyAccountPicker
          branchId={saleBranchId}
          label={t('moneyAccounts.picker.refundFrom')}
          value={refundAccount}
          onChange={edit(setRefundAccount)}
          error={say(serverError.fieldErrors.refundAccountId)}
        />
      )}

      <AlreadySaved once={once} onFinish={onCancel} onAnother={submit} />
      <FormError message={say(serverError.formError)} />
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>
          {t('stock.actions.goBack')}
        </Button>
        <Button type="submit" loading={mutation.isPending} disabled={Boolean(overMax.length || once.saved)}>
          {t('returns.confirm')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * A customer brings goods back: choose how many of each and see the refund.
 * After saving, the same dialog shows the slip to print or send.
 * onRefresh() when it closes and the return may have been saved.
 */
export default function ReturnDialog({ sale, open, onOpenChange, onDone, onRefresh }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [slip, setSlip] = useState(null);
  const change = (o) => {
    if (!o) setSlip(null);
    onOpenChange(o);
  };
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent title={slip ? t('slips.return.title') : t('returns.title')}>
        {open && slip && <SlipPanel inDialog slip={slip} onDone={() => change(false)} />}
        {open && sale && !slip && (
          <ReturnForm
            sale={sale}
            onRefresh={onRefresh}
            onCancel={() => change(false)}
            onDone={(ret) => {
              onDone?.(ret);
              const saved = returnSlip(ret, { sale, user });
              if (saved) setSlip(saved);
              else change(false);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
