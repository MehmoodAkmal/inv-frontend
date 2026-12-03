import { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { BranchDot, Button, Drawer, DrawerContent, Select, branchColorClass, cn, focusRing } from '../../../design-system';
import { getStock } from '../../../services/stockService';
import { getItems } from '../../../services/itemService';
import { sendTransfer } from '../../../services/transferService';
import { errorMessage, formatQty, idOf, newIdempotencyKey, unwrap, useStockAccess } from '../stockShared';
import { hasErrors, validateTransfer } from './transferUtils';
import ItemPicker from '../parts/ItemPicker';
import NumberInput from '../parts/NumberInput';
import TextArea from '../parts/TextArea';

function TransferForm({ presetItemId, onDone }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { isOwner, branchId, branches, activeBranches, ownBranch } = useStockAccess();
  const [fromBranchId, setFrom] = useState(() => (isOwner ? (branchId !== 'all' ? branchId : '') : (ownBranch?.id ?? '')));
  const [toBranchId, setTo] = useState('');
  const [lines, setLines] = useState(() => (presetItemId ? [{ itemId: presetItemId, quantity: '' }] : []));
  const [note, setNote] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const keyRef = useRef(null); // one key per send attempt; kept for a retry of the same attempt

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
    available: fromBranchId ? (available.get(idOf(it)) ?? 0) : undefined,
  }));
  const nameById = new Map(options.map((o) => [o.id, o.name]));
  const fullLines = lines.map((l) => ({ ...l, available: available.get(l.itemId) ?? 0 }));
  const errors = validateTransfer({ fromBranchId, toBranchId, lines: fullLines });

  const changed = (fn) => (...args) => {
    keyRef.current = null; // the form changed: a new send is a new attempt
    fn(...args);
  };

  const mutation = useMutation({
    mutationFn: ({ payload, key }) => sendTransfer(payload, key).then(unwrap),
    onSuccess: (tr) => {
      keyRef.current = null;
      toast.success(t('transfers.toast.sent', { number: tr?.transferNumber ?? '' }));
      qc.invalidateQueries({ queryKey: ['stock'] });
      qc.invalidateQueries({ queryKey: ['transfers'] });
      qc.invalidateQueries({ queryKey: ['home'] });
      onDone(tr);
    },
    onError: (err) => toast.error(errorMessage(err, t('transfers.toast.sendFailed'))),
  });

  const submit = (e) => {
    e.preventDefault();
    setShowErrors(true);
    if (hasErrors(errors)) return;
    if (!keyRef.current) keyRef.current = newIdempotencyKey();
    mutation.mutate({
      key: keyRef.current,
      payload: {
        ...(isOwner ? { fromBranchId } : {}),
        toBranchId,
        items: fullLines.map((l) => ({ itemId: l.itemId, quantity: Number(l.quantity) })),
        ...(note.trim() ? { note: note.trim() } : {}),
      },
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

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4 px-4 pb-4">
      {isOwner ? (
        <Select
          label={t('transfers.form.from')}
          required
          value={fromBranchId}
          onValueChange={changed(setFrom)}
          options={branchOptions('')}
          placeholder={t('transfers.form.chooseBranch')}
          error={showErrors && errors.from ? t(errors.from) : undefined}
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

      {toOptions.length === 0 && !isOwner ? (
        <p className="rounded-md bg-warning/10 p-3 text-body-sm text-warning">{t('transfers.form.noBranches')}</p>
      ) : (
        <Select
          label={t('transfers.form.to')}
          required
          value={toBranchId}
          onValueChange={changed(setTo)}
          options={toOptions}
          placeholder={t('transfers.form.chooseBranch')}
          error={showErrors && errors.to ? t(errors.to) : undefined}
        />
      )}

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1.5 text-body-sm font-medium text-fg">{t('transfers.form.items')}</legend>
        <ItemPicker
          options={options}
          excludeIds={lines.map((l) => l.itemId)}
          disabled={!fromBranchId}
          onPick={changed((o) => setLines((ls) => [...ls, { itemId: o.id, quantity: '' }]))}
        />
        {!fromBranchId && <p className="text-caption text-muted">{t('transfers.form.pickFromFirst')}</p>}
        {showErrors && errors.items && (
          <p className="text-caption font-medium text-danger" role="alert">{t(errors.items)}</p>
        )}
        <ul className="flex flex-col gap-2">
          {fullLines.map((l) => {
            const err = errors.lines[l.itemId];
            return (
              <li key={l.itemId} className="rounded-md border border-border p-3">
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
                <NumberInput
                  label={t('transfers.form.quantity')}
                  value={l.quantity}
                  onChange={changed((v) => setLines((ls) => ls.map((x) => (x.itemId === l.itemId ? { ...x, quantity: v } : x))))}
                  hint={t('transfers.form.available', { qty: formatQty(l.available) })}
                  error={showErrors && err ? t(err.key, err.values) : undefined}
                  className="mt-1"
                />
              </li>
            );
          })}
        </ul>
      </fieldset>

      <TextArea label={t('transfers.form.note')} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />

      <div className="sticky bottom-0 -mx-4 flex gap-2 border-t border-border bg-surface-raised px-4 py-3">
        <Button type="submit" loading={mutation.isPending} className="flex-1">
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
