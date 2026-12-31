import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { BranchDot, Button, Drawer, DrawerContent, FormError, Select, branchColorClass, cn, focusRing } from '../../../design-system';
import { ALREADY_SAVED, AlreadySaved, StillNeeded, messageText, parseServerError, useFocusOnError, useSaveOnce, isEmpty, missingLabels } from '../../../forms';
import PackText from '../../../components/PackText';
import { getStock } from '../../../services/stockService';
import { getItems } from '../../../services/itemService';
import { sendTransfer } from '../../../services/transferService';
import { formatQty, idOf, unwrap, useStockAccess } from '../stockShared';
import { hasErrors, validateTransfer } from './transferUtils';
import ItemPicker from '../parts/ItemPicker';
import { roundQty, unitAllowsDecimals } from '../../../utils/quantity';
import { useScanGuard } from '../../../utils/useScanGuard';
import { findByCode } from '../../counter/scanner';
import ScanMessage from '../parts/ScanMessage';
import QtyInput from '../parts/QtyInput';
import TextArea from '../parts/TextArea';

function TransferForm({ presetItemId, onDone, onCancel }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { isOwner, branchId, branches, activeBranches, ownBranch } = useStockAccess();
  const [fromBranchId, setFrom] = useState(() => (isOwner ? (branchId !== 'all' ? branchId : '') : (ownBranch?.id ?? '')));
  const [toBranchId, setTo] = useState('');
  const [lines, setLines] = useState(() => (presetItemId ? [{ itemId: presetItemId, quantity: '' }] : []));
  const [note, setNote] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['stock'] });
    qc.invalidateQueries({ queryKey: ['transfers'] });
    qc.invalidateQueries({ queryKey: ['home'] });
  };
  const once = useSaveOnce({ refresh }); // one key as long as the form is open, also when a line changes
  const sending = useRef(false); // a second tap before the button turns off
  // The failed send: under the branch / note, on the product line (items.N.x), or above Send.
  const [serverError, setServerError] = useState(null);
  const [sentIds, setSentIds] = useState([]);
  const { formRef, formErrorRef, focusError } = useFocusOnError();
  const say = (m) => messageText(t, m);

  const items = useQuery({ queryKey: ['items', 'active'], queryFn: () => getItems().then(unwrap) });
  const stock = useQuery({
    queryKey: ['stock', 'levels', fromBranchId],
    queryFn: () => getStock({ branchId: fromBranchId }).then(unwrap),
    enabled: Boolean(fromBranchId),
  });

  const available = useMemo(() => {
    const m = new Map();
    for (const s of stock.data ?? []) if (idOf(s.branchId) === fromBranchId) m.set(idOf(s.itemId), Number(s.quantity) || 0);
    return m;
  }, [stock.data, fromBranchId]);

  const options = (items.data ?? []).map((it) => ({
    id: idOf(it),
    name: it.name,
    sku: it.sku,
    barcode: it.barcode,
    available: fromBranchId ? (available.get(idOf(it)) ?? 0) : undefined,
  }));
  const nameById = new Map(options.map((o) => [o.id, o.name]));
  const itemById = new Map((items.data ?? []).map((it) => [idOf(it), it]));
  const fullLines = lines.map((l) => ({ ...l, available: available.get(l.itemId) ?? 0, unit: itemById.get(l.itemId)?.unit }));
  const errors = validateTransfer({ fromBranchId, toBranchId, lines: fullLines });

  const changed = (fn) => (...args) => {
    setServerError(null);
    fn(...args);
  };
  const lineError = (itemId) => {
    const i = sentIds.indexOf(itemId);
    return i >= 0 ? serverError?.lineErrors.items?.[i]?.text : undefined;
  };

  const mutation = useMutation({
    mutationFn: (payload) => once.send((key) => sendTransfer(payload, key).then(unwrap)),
    onSuccess: (tr) => {
      if (tr === ALREADY_SAVED) return; // <AlreadySaved> asks what to do
      toast.success(t('transfers.toast.sent', { number: tr?.transferNumber ?? '' }));
      refresh();
      onDone(tr);
    },
    onError: (err) => {
      setServerError(
        parseServerError(err, {
          fieldNames: ['fromBranchId', 'toBranchId', 'items', 'note'],
          lists: ['items'],
        })
      );
      focusError();
    },
    onSettled: () => {
      sending.current = false;
    },
  });

  // Barcode scanning: a scan adds 1 of the product (kg / litre: the quantity is typed)
  const [scanNote, setScanNote] = useState(null);
  const [focusLine, setFocusLine] = useState(null); // { itemId } after a scan
  const searchRef = useRef(null);
  const tell = (tone, key, values, code) => setScanNote({ tone, text: t(key, values), code });

  const addScanned = (item) => {
    const id = idOf(item);
    const { name, unit } = item;
    if (stock.isLoading) return tell('warning', 'scan.wait');
    if (stock.isError) return tell('danger', 'scan.stockFailed');
    const inStock = available.get(id) ?? 0;
    if (inStock <= 0) return tell('warning', 'scan.noStock', { name });
    const line = lines.find((l) => l.itemId === id);
    if (unitAllowsDecimals(unit)) {
      if (!line) changed(setLines)((ls) => [...ls, { itemId: id, quantity: '' }]);
      tell('success', 'scan.enterQty', { name });
    } else {
      const next = roundQty((Number(line?.quantity) || 0) + 1);
      if (next > inStock) return tell('warning', 'scan.onlyAvailable', { name, qty: formatQty(inStock) });
      const quantity = String(next);
      changed(setLines)((ls) =>
        line ? ls.map((l) => (l.itemId === id ? { ...l, quantity } : l)) : [...ls, { itemId: id, quantity }]
      );
      tell('success', 'scan.added', { name, qty: quantity });
    }
    setFocusLine({ itemId: id });
  };

  useScanGuard({
    scopeRef: formRef,
    blockEnter: true,
    onScan: (code) => {
      if (mutation.isPending) return;
      if (!fromBranchId) return tell('warning', 'scan.pickFrom');
      if (items.isLoading) return tell('warning', 'scan.wait');
      const item = findByCode(items.data ?? [], code);
      if (!item) return tell('danger', 'scan.notFound', undefined, code);
      addScanned(item);
    },
  });

  useEffect(() => {
    if (!focusLine) return;
    const row = formRef.current?.querySelector(`[data-line="${focusLine.itemId}"]`);
    const quantity = row?.querySelector('input');
    if (quantity && !quantity.value) quantity.focus();
    else searchRef.current?.focus({ preventScroll: true });
    row?.scrollIntoView?.({ block: 'nearest' });
  }, [focusLine, formRef]);

  const submit = (e) => {
    e?.preventDefault();
    if (mutation.isPending || sending.current) return;
    setShowErrors(true);
    setServerError(null);
    if (hasErrors(errors)) {
      focusError();
      return;
    }
    setSentIds(fullLines.map((l) => l.itemId));
    sending.current = true;
    mutation.mutate({
      ...(isOwner ? { fromBranchId } : {}),
      toBranchId,
      items: fullLines.map((l) => ({ itemId: l.itemId, quantity: Number(l.quantity) })),
      ...(note.trim() ? { note: note.trim() } : {}),
    });
  };

  const branchOptions = (exclude) =>
    activeBranches
      .filter((b) => String(b._id) !== exclude)
      .map((b) => ({
        value: String(b._id),
        label: b.name,
        icon: <BranchDot colorClass={branchColorClass(b, branches)} />,
      }));
  const toOptions = branchOptions(fromBranchId);

  const noOtherBranch = toOptions.length === 0 && !isOwner;
  const missing = missingLabels(
    {
      ...(isOwner ? { from: t('transfers.form.from') } : {}),
      ...(noOtherBranch ? {} : { to: t('transfers.form.to') }),
      // Products can only be picked once the branch they leave is known
      ...(fromBranchId ? { items: t('transfers.form.items') } : {}),
    },
    { from: fromBranchId, to: toBranchId, items: lines },
    errors
  );
  if (lines.some((l) => isEmpty(l.quantity))) missing.push(t('transfers.form.quantity'));

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-4 px-4 pb-4">
      {isOwner ? (
        <Select
          label={t('transfers.form.from')}
          required
          value={fromBranchId}
          onValueChange={changed(setFrom)}
          options={branchOptions('')}
          placeholder={t('transfers.form.chooseBranch')}
          error={showErrors && errors.from ? t(errors.from) : say(serverError?.fieldErrors.fromBranchId)}
        />
      ) : (
        <div>
          <p className="text-body-sm font-medium text-fg">{t('transfers.form.from')}</p>
          <p className="mt-1 flex min-h-touch items-center gap-2 text-body-sm">
            <BranchDot colorClass={branchColorClass(ownBranch?.id, branches)} />
            {ownBranch?.name || t('shell.yourBranch')}
          </p>
        </div>
      )}

      {noOtherBranch ? (
        <p className="rounded-md bg-warning/10 p-3 text-body-sm text-warning">{t('transfers.form.noBranches')}</p>
      ) : (
        <Select
          label={t('transfers.form.to')}
          required
          value={toBranchId}
          onValueChange={changed(setTo)}
          options={toOptions}
          placeholder={t('transfers.form.chooseBranch')}
          error={showErrors && errors.to ? t(errors.to) : say(serverError?.fieldErrors.toBranchId)}
        />
      )}

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1.5 text-body-sm font-medium text-fg">{t('transfers.form.items')}</legend>
        <ItemPicker
          options={options}
          excludeIds={lines.map((l) => l.itemId)}
          disabled={!fromBranchId}
          onPick={changed((o) => setLines((ls) => [...ls, { itemId: o.id, quantity: '' }]))}
          onCode={(o) => addScanned((items.data ?? []).find((it) => idOf(it) === o.id))}
          inputRef={searchRef}
        />
        <ScanMessage message={scanNote} />
        {!fromBranchId && <p className="text-caption text-muted">{t('transfers.form.pickFromFirst')}</p>}
        {showErrors && errors.items ? (
          <p className="text-caption font-medium text-danger" role="alert">{t(errors.items)}</p>
        ) : (
          serverError?.fieldErrors.items && (
            <p className="text-caption font-medium text-danger" role="alert">{say(serverError.fieldErrors.items)}</p>
          )
        )}
        <ul className="flex flex-col gap-2">
          {fullLines.map((l) => {
            const err = errors.lines[l.itemId];
            return (
              <li
                key={l.itemId}
                data-line={l.itemId}
                className={cn('rounded-md border border-border p-3', focusLine?.itemId === l.itemId && 'border-primary ring-2 ring-primary/40')}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 pt-2 text-body-sm font-semibold text-fg">{nameById.get(l.itemId) ?? '…'}</p>
                  <button
                    type="button"
                    onClick={changed(() => setLines((ls) => ls.filter((x) => x.itemId !== l.itemId)))}
                    className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted hover:bg-fg/5 hover:text-danger', focusRing)}
                    aria-label={t('transfers.form.remove', { name: nameById.get(l.itemId) ?? '' })}
                  >
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
                <QtyInput
                  label={t('transfers.form.quantity')}
                  value={l.quantity}
                  unit={l.unit}
                  onChange={changed((v) => setLines((ls) => ls.map((x) => (x.itemId === l.itemId ? { ...x, quantity: v } : x))))}
                  hint={t('transfers.form.available', { qty: formatQty(l.available) })}
                  error={showErrors && err ? t(err.key, err.values) : lineError(l.itemId)}
                  className="mt-1"
                />
                <PackText typed qty={l.quantity} item={itemById.get(l.itemId)} className="mt-1 text-end" />
              </li>
            );
          })}
        </ul>
      </fieldset>

      <TextArea
        label={t('transfers.form.note')}
        value={note}
        onChange={(e) => {
          setServerError(null);
          setNote(e.target.value);
        }}
        maxLength={500}
        error={say(serverError?.fieldErrors.note)}
      />

      <AlreadySaved once={once} titleFor={() => t('alreadySaved.transfer')} onFinish={onCancel} onAnother={submit} />
      <FormError ref={formErrorRef} message={say(serverError?.formError)} />
      <div className="sticky bottom-0 -mx-4 flex flex-wrap gap-2 border-t border-border bg-surface-raised px-4 py-3">
        <StillNeeded names={missing} />
        <Button type="submit" loading={mutation.isPending} disabled={missing.length > 0 || Boolean(once.saved)} className="flex-1">
          {t('transfers.form.send')}
        </Button>
      </div>
    </form>
  );
}

/** Drawer with the "send stock to another branch" form. */
export default function NewTransferDrawer({ open, onOpenChange, presetItemId, onSent }) {
  const { t } = useTranslation();
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent title={t('transfers.form.title')} className="w-[min(30rem,100vw)]">
        {open && (
          <TransferForm
            presetItemId={presetItemId}
            onCancel={() => onOpenChange(false)}
            onDone={(tr) => {
              onOpenChange(false);
              onSent?.(tr);
            }}
          />
        )}
      </DrawerContent>
    </Drawer>
  );
}
