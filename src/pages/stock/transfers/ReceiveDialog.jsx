import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, Dialog, DialogContent, DialogFooter, FormError, cn } from '../../../design-system';
import PackText from '../../../components/PackText';
import { getItems } from '../../../services/itemService';
import { messageText, parseServerError, useFocusOnError } from '../../../forms';
import { receiveTransfer } from '../../../services/transferService';
import { formatQty, idOf, unwrap } from '../stockShared';
import { receiveSummary } from './transferUtils';
import { qtyDecimals } from '../../../utils/quantity';
import NumberInput from '../parts/NumberInput';
import TextArea from '../parts/TextArea';

function ReceiveForm({ transfer, onDone, onCancel }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [received, setReceived] = useState({});
  const [note, setNote] = useState('');
  const summary = receiveSummary(transfer.items, received);
  // The failed save: 'items.N.receivedQuantity' goes on line N of what was sent, the rest above the buttons.
  const [serverError, setServerError] = useState(null);
  const [sentIds, setSentIds] = useState([]);
  const { formRef, formErrorRef, focusError } = useFocusOnError();
  // For the units, and to show the numbers in bags; without the list they stay plain
  const items = useQuery({ queryKey: ['items', 'active'], queryFn: () => getItems().then(unwrap) });
  const itemById = new Map((items.data ?? []).map((it) => [idOf(it), it]));
  const say = (m) => messageText(t, m);
  const lineError = (itemId) => {
    const i = sentIds.indexOf(itemId);
    return i >= 0 ? serverError?.lineErrors.items?.[i]?.text : undefined;
  };

  const mutation = useMutation({
    mutationFn: (body) => receiveTransfer(transfer._id, body).then(unwrap),
    onSuccess: () => {
      toast.success(t('transfers.toast.received', { number: transfer.transferNumber }));
      qc.invalidateQueries({ queryKey: ['stock'] });
      qc.invalidateQueries({ queryKey: ['transfers'] });
      qc.invalidateQueries({ queryKey: ['transfer', transfer._id] });
      qc.invalidateQueries({ queryKey: ['home'] });
      onDone();
    },
    onError: (err) => {
      setServerError(parseServerError(err, { fieldNames: ['note'], lists: ['items'] }));
      focusError();
    },
  });

  const edit = (fn) => (...args) => {
    setServerError(null);
    fn(...args);
  };

  const submit = (e) => {
    e.preventDefault();
    if (!summary.valid || mutation.isPending) return;
    setServerError(null);
    setSentIds(summary.lines.map((l) => l.itemId));
    mutation.mutate({
      items: summary.lines.map((l) => ({ itemId: l.itemId, receivedQuantity: l.received })),
      ...(note.trim() ? { note: note.trim() } : {}),
    });
  };

  return (
    <form ref={formRef} onSubmit={submit} noValidate>
      <p className="mb-3 text-body-sm text-muted">{t('transfers.receive.help')}</p>
      <ul className="flex flex-col gap-3">
        {summary.lines.map((l) => (
          <li key={l.itemId} className="rounded-md border border-border p-3">
            <p className="text-body-sm font-semibold text-fg">{l.itemName}</p>
            <div className="mt-2 grid grid-cols-[1fr_auto] items-end gap-3">
              <NumberInput
                label={t('transfers.receive.arrived', { sent: formatQty(l.sent) })}
                value={received[l.itemId] ?? String(l.sent)}
                // Not known (yet): decimals can be typed, or 2.5 would become 25
                decimals={qtyDecimals(itemById.get(l.itemId)?.unit ?? 'kg')}
                onChange={edit((v) => setReceived((r) => ({ ...r, [l.itemId]: v })))}
                error={!l.valid ? t('transfers.receive.tooMany', { sent: formatQty(l.sent) }) : lineError(l.itemId)}
              />
              <p
                className={cn(
                  'money min-h-touch pb-2.5 text-body-sm font-semibold',
                  l.shortfall > 0 ? 'text-danger' : 'text-success'
                )}
                aria-live="polite"
              >
                {l.shortfall > 0 ? t('transfers.receive.short', { qty: formatQty(l.shortfall) }) : t('transfers.receive.allHere')}
              </p>
            </div>
            <PackText typed qty={l.valid ? l.received : 0} item={itemById.get(l.itemId)} />
          </li>
        ))}
      </ul>
      {summary.totalShortfall > 0 && (
        <p className="mt-3 rounded-md bg-danger/10 p-3 text-body-sm font-medium text-danger" role="status">
          {t('transfers.receive.totalShort', { count: summary.totalShortfall })}
        </p>
      )}
      <TextArea
        className="mt-3"
        label={t('transfers.form.note')}
        value={note}
        onChange={edit((e) => setNote(e.target.value))}
        maxLength={500}
        error={say(serverError?.fieldErrors.note)}
      />
      <FormError ref={formErrorRef} className="mt-3" message={say(serverError?.formError)} />
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>
          {t('stock.actions.goBack')}
        </Button>
        <Button type="submit" loading={mutation.isPending} disabled={!summary.valid}>
          {t('transfers.receive.confirm')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Book a transfer in: how many of each line actually arrived. */
export default function ReceiveDialog({ transfer, open, onOpenChange }) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t('transfers.receive.title', { number: transfer?.transferNumber ?? '' })}>
        {open && transfer && (
          <ReceiveForm transfer={transfer} onDone={() => onOpenChange(false)} onCancel={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}
