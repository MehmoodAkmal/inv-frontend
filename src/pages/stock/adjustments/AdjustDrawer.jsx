import { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { BranchDot, Button, Drawer, DrawerContent, FormError, Select, branchColorClass } from '../../../design-system';
import { ALREADY_SAVED, AlreadySaved, StillNeeded, messageText, parseServerError, useFocusOnError, useSaveOnce, missingLabels } from '../../../forms';
import { useCurrency } from '../../../utils/currency';
import PackText from '../../../components/PackText';
import { useCanSeeCost } from '../../../utils/useCanSeeCost';
import { roundQty } from '../../../utils/quantity';
import { useScanGuard } from '../../../utils/useScanGuard';
import { findByCode } from '../../counter/scanner';
import ScanMessage from '../parts/ScanMessage';
import { getStock } from '../../../services/stockService';
import { getItems } from '../../../services/itemService';
import { createAdjustment } from '../../../services/adjustmentService';
import { formatQty, idOf, toQty, unwrap, useStockAccess } from '../stockShared';
import { REASONS_FOR, adjustmentValue, needsApproval, validateAdjustment } from './adjustmentUtils';
import { useApprovalLimit } from './useApprovalLimit';
import ItemPicker from '../parts/ItemPicker';
import QtyInput from '../parts/QtyInput';
import QuickFilter from '../parts/QuickFilter';
import TextArea from '../parts/TextArea';

// Server body key → the form's field (the quantity box is sent as quantityChange).
const FIELD_MAP = { branchId: 'branch', itemId: 'item', quantityChange: 'quantity' };
const SERVER_FIELDS = ['branch', 'item', 'quantity', 'reason', 'note'];

function AdjustForm({ presetItemId, onDone }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const qc = useQueryClient();
  const { isOwner, branchId: chosen, branches, activeBranches, ownBranch } = useStockAccess();
  const limit = useApprovalLimit();
  // Without the cost the value of a change is unknown here: the server decides if it needs approval
  const canSeeCost = useCanSeeCost();
  const [branchId, setBranchId] = useState(() => (isOwner ? (chosen !== 'all' ? chosen : '') : (ownBranch?.id ?? '')));
  const [itemId, setItemId] = useState(presetItemId ?? '');
  const [direction, setDirection] = useState('remove');
  const [qtyRaw, setQtyRaw] = useState('');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const [serverError, setServerError] = useState(null);
  const { formRef, formErrorRef, focusError } = useFocusOnError();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['stock'] });
    qc.invalidateQueries({ queryKey: ['adjustments'] });
    qc.invalidateQueries({ queryKey: ['home'] });
  };
  const once = useSaveOnce({ refresh }); // one key as long as the form is open, also when the quantity changes
  const sending = useRef(false); // a second tap before the button turns off
  // Any change makes the old server message stale
  const edit = (fn) => (...args) => {
    setServerError(null);
    fn(...args);
  };

  const items = useQuery({ queryKey: ['items', 'active'], queryFn: () => getItems().then(unwrap) });
  const stock = useQuery({
    queryKey: ['stock', 'levels', branchId],
    queryFn: () => getStock({ branchId }).then(unwrap),
    enabled: Boolean(branchId),
  });
  const available = useMemo(() => {
    const m = new Map();
    for (const s of stock.data ?? []) if (idOf(s.branchId) === branchId) m.set(idOf(s.itemId), Number(s.quantity) || 0);
    return m;
  }, [stock.data, branchId]);

  const item = (items.data ?? []).find((it) => idOf(it) === itemId);
  const quantity = toQty(qtyRaw);
  const inStock = branchId && itemId ? (available.get(itemId) ?? 0) : undefined;
  const value = adjustmentValue(quantity, item?.costPrice);
  const approval = needsApproval({ isOwner, value, limit });
  const errors = validateAdjustment({ branchId, itemId, direction, quantity, available: inStock, reason, note, unit: item?.unit });
  const err = (k) =>
    tried && errors[k]
      ? t(errors[k], { available: formatQty(inStock ?? 0) })
      : messageText(t, serverError?.fieldErrors[k]);

  const mutation = useMutation({
    mutationFn: (body) => once.send((key) => createAdjustment(body, key).then(unwrap)),
    onSuccess: (adj) => {
      if (adj === ALREADY_SAVED) return; // <AlreadySaved> asks what to do
      toast.success(adj?.status === 'pending' ? t('adjustments.toast.pending') : t('adjustments.toast.applied'));
      refresh();
      onDone();
    },
    onError: (e) => {
      setServerError(parseServerError(e, { fieldNames: SERVER_FIELDS, fieldMap: FIELD_MAP }));
      focusError();
    },
    onSettled: () => {
      sending.current = false;
    },
  });

  // Barcode scanning: a scan only chooses the product, never the quantity
  const [scanNote, setScanNote] = useState(null);
  useScanGuard({
    scopeRef: formRef,
    blockEnter: true,
    onScan: (code) => {
      if (mutation.isPending) return;
      if (items.isLoading) return setScanNote({ tone: 'warning', text: t('scan.wait') });
      const found = findByCode(items.data ?? [], code);
      if (!found) return setScanNote({ tone: 'danger', text: t('scan.notFound'), code });
      setScanNote(null);
      if (idOf(found) === itemId) return;
      edit(setItemId)(idOf(found));
      if (itemId) setQtyRaw(''); // the number typed was for the other product
    },
  });

  const submit = (e) => {
    e?.preventDefault();
    if (mutation.isPending || sending.current) return;
    setTried(true);
    setServerError(null);
    if (Object.keys(errors).length) {
      focusError();
      return;
    }
    sending.current = true;
    mutation.mutate({
      ...(isOwner ? { branchId } : {}),
      itemId,
      quantityChange: direction === 'add' ? quantity : -quantity,
      reason,
      ...(note.trim() ? { note: note.trim() } : {}),
    });
  };

  const options = (items.data ?? []).map((it) => ({
    id: idOf(it),
    name: it.name,
    sku: it.sku,
    barcode: it.barcode,
    available: branchId ? (available.get(idOf(it)) ?? 0) : undefined,
  }));
  const reasonOptions = REASONS_FOR[direction].map((r) => ({ value: r, label: t(`adjustments.reasons.${r}`) }));
  const after = typeof inStock === 'number' && quantity ? roundQty(inStock + (direction === 'add' ? quantity : -quantity)) : null;

  const missing = missingLabels(
    {
      ...(isOwner ? { branch: t('adjustments.form.branch') } : {}),
      item: t('adjustments.form.product'),
      quantity: t('adjustments.form.quantity'),
      reason: t('adjustments.form.reason'),
      note: t('adjustments.form.note'),
    },
    { branch: branchId, item: itemId, quantity: qtyRaw, reason, note },
    errors
  );

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-4 px-4 pb-4">
      {isOwner ? (
        <Select
          label={t('adjustments.form.branch')}
          required
          value={branchId}
          onValueChange={edit(setBranchId)}
          placeholder={t('transfers.form.chooseBranch')}
          options={activeBranches.map((b) => ({
            value: String(b._id),
            label: b.name,
            icon: <BranchDot colorClass={branchColorClass(b, branches)} />,
          }))}
          error={err('branch')}
        />
      ) : (
        <div>
          <p className="text-body-sm font-medium text-fg">{t('adjustments.form.branch')}</p>
          <p className="mt-1 flex min-h-touch items-center gap-2 text-body-sm">
            <BranchDot colorClass={branchColorClass(ownBranch?.id, branches)} />
            {ownBranch?.name || t('shell.yourBranch')}
          </p>
        </div>
      )}

      <div>
        <p className="mb-1.5 text-body-sm font-medium text-fg">
          {t('adjustments.form.product')}
          <span className="ms-0.5 text-danger" aria-hidden="true">*</span>
        </p>
        {item ? (
          <div className="flex items-center justify-between gap-2 rounded-md border border-border p-3">
            <div className="min-w-0">
              <p className="truncate text-body-sm font-semibold text-fg">{item.name}</p>
              {typeof inStock === 'number' && (
                <p className="text-caption text-muted">{t('adjustments.form.inStock', { qty: formatQty(inStock) })}</p>
              )}
            </div>
            <Button variant="ghost" size="sm" onClick={edit(() => setItemId(''))}>
              {t('adjustments.form.change')}
            </Button>
          </div>
        ) : (
          <ItemPicker options={options} onPick={edit((o) => setItemId(o.id))} label={t('transfers.form.findProduct')} />
        )}
        {err('item') && (
          <p className="mt-1 text-caption font-medium text-danger" role="alert">{err('item')}</p>
        )}
        <ScanMessage message={scanNote} className="mt-2" />
      </div>

      <QuickFilter
        label={t('adjustments.form.direction')}
        value={direction}
        onChange={edit((d) => {
          setDirection(d);
          if (reason && !REASONS_FOR[d].includes(reason)) setReason('');
        })}
        options={[
          { value: 'remove', label: t('adjustments.form.remove') },
          { value: 'add', label: t('adjustments.form.add') },
        ]}
      />

      <div>
        <QtyInput
          label={t('adjustments.form.quantity')}
          required
          value={qtyRaw}
          unit={item?.unit}
          onChange={edit(setQtyRaw)}
          hint={after !== null ? t('adjustments.form.after', { qty: formatQty(after) }) : undefined}
          error={err('quantity')}
        />
        <PackText typed qty={quantity} item={item} className="mt-1 text-end" />
      </div>

      <Select
        label={t('adjustments.form.reason')}
        required
        value={reason}
        onValueChange={edit(setReason)}
        options={reasonOptions}
        placeholder={t('adjustments.form.chooseReason')}
        error={err('reason')}
      />
      <TextArea
        label={t('adjustments.form.note')}
        required={reason === 'other'}
        value={note}
        onChange={edit((e) => setNote(e.target.value))}
        maxLength={500}
        error={err('note')}
      />

      {canSeeCost && item && quantity ? (
        <div
          role="status"
          className={
            approval
              ? 'rounded-md bg-warning/10 p-3 text-body-sm text-warning'
              : 'rounded-md bg-info/10 p-3 text-body-sm text-info'
          }
        >
          <p className="font-semibold">{t('adjustments.form.value', { value: fmtCurr(value, 0) })}</p>
          <p className="mt-0.5">
            {approval
              ? t('adjustments.form.needsApproval', { limit: fmtCurr(limit, 0) })
              : t('adjustments.form.rightAway')}
          </p>
        </div>
      ) : null}

      <AlreadySaved
        once={once}
        titleFor={(qty) => (qty === null ? null : t('alreadySaved.quantity', { qty: `\u2066${formatQty(qty, { sign: true })}\u2069` }))}
        onFinish={onDone}
        onAnother={submit}
      />
      <FormError ref={formErrorRef} message={messageText(t, serverError?.formError)} />
      <div className="sticky bottom-0 -mx-4 flex flex-wrap gap-2 border-t border-border bg-surface-raised px-4 py-3">
        <StillNeeded names={missing} />
        <Button type="submit" loading={mutation.isPending} disabled={missing.length > 0 || Boolean(once.saved)} className="w-full">
          {approval ? t('adjustments.form.sendForApproval') : t('adjustments.form.save')}
        </Button>
      </div>
    </form>
  );
}

/** Drawer for adding or removing stock by hand (damaged, lost, found…). */
export default function AdjustDrawer({ open, onOpenChange, presetItemId }) {
  const { t } = useTranslation();
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent title={t('adjustments.form.title')} className="w-[min(30rem,100vw)]">
        {open && <AdjustForm presetItemId={presetItemId} onDone={() => onOpenChange(false)} />}
      </DrawerContent>
    </Drawer>
  );
}
