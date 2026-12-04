import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import {
  BranchDot,
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  MoneyInput,
  Select,
  branchColorClass,
  cn,
  focusRing,
} from '../../design-system';
import { paySupplier } from '../../services/supplierService';
import { errorMessage, newIdempotencyKey, unwrap } from '../stock/stockShared';
import TextArea from '../stock/parts/TextArea';
import { useMoney } from '../dayclose/useMoney';
import { useSupplierAccess } from './useSupplierAccess';
import { balanceAfterPayment, validatePayment } from './supplierUtils';
import { refreshSuppliers } from './supplierQueries';

function PayForm({ supplier, onDone, onCancel }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const money = useMoney();
  const access = useSupplierAccess();
  const owed = Number(supplier.currentBalance) || 0;
  const [amount, setAmount] = useState(owed > 0 ? String(owed) : '');
  const [advance, setAdvance] = useState(owed <= 0);
  const [branchId, setBranchId] = useState(() => {
    if (!access.isOwner) return access.ownBranch?.id ?? '';
    const top = access.selectedBranchId;
    if (top && top !== 'all' && access.activeBranches.some((b) => String(b._id) === top)) return top;
    return access.activeBranches.length === 1 ? String(access.activeBranches[0]._id) : '';
  });
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const keyRef = useRef(null); // one key per payment attempt; kept when the same attempt is retried

  // Staff always pay from their own branch (the server sets it), so only the owner picks one
  const error = validatePayment({ amount, owed, advance, branchId: access.isOwner ? branchId : undefined });
  const after = balanceAfterPayment(owed, Number(amount) || 0);
  const changed = (fn) => (v) => {
    keyRef.current = null; // the form changed: a new attempt
    fn(v);
  };

  const pay = useMutation({
    mutationFn: ({ key }) =>
      paySupplier(
        supplier._id,
        {
          amount: Number(amount),
          ...(access.isOwner ? { branchId } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
          ...(advance ? { allowAdvance: true } : {}),
        },
        key
      ).then(unwrap),
    onSuccess: () => {
      keyRef.current = null;
      toast.success(t('suppliers.toast.paid', { amount: money(Number(amount)), name: supplier.name }));
      refreshSuppliers(qc);
      onDone();
    },
    onError: (err) => toast.error(errorMessage(err, t('suppliers.toast.payFailed'))),
  });

  const submit = (e) => {
    e.preventDefault();
    setTried(true);
    if (error) return;
    if (!keyRef.current) keyRef.current = newIdempotencyKey();
    pay.mutate({ key: keyRef.current });
  };

  const amountError = error && error.key !== 'suppliers.pay.errors.branch' ? error : null;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <p className="text-body-sm text-muted">
        {owed > 0
          ? t('suppliers.pay.owedNow', { amount: money(owed) })
          : owed < 0
            ? t('suppliers.pay.aheadNow', { amount: money(-owed) })
            : t('suppliers.pay.nothingNow')}
      </p>
      <MoneyInput
        label={t('suppliers.pay.amount')}
        required
        value={amount}
        onChange={changed(setAmount)}
        autoFocus
        error={
          tried && amountError
            ? t(amountError.key, amountError.values?.owed !== undefined ? { owed: money(amountError.values.owed) } : {})
            : undefined
        }
      />
      <label className={cn('flex min-h-touch cursor-pointer items-center gap-3 rounded-md text-body-sm text-fg', focusRing)}>
        <input
          type="checkbox"
          checked={advance}
          onChange={(e) => changed(setAdvance)(e.target.checked)}
          className="h-5 w-5 rounded border-border text-primary focus:ring-ring"
        />
        <span>
          <span className="block font-medium">{t('suppliers.pay.advance')}</span>
          <span className="block text-caption text-muted">{t('suppliers.pay.advanceHint')}</span>
        </span>
      </label>

      {access.isOwner ? (
        <Select
          label={t('suppliers.pay.branch')}
          hint={t('suppliers.pay.branchHint')}
          required
          value={branchId || undefined}
          onValueChange={changed(setBranchId)}
          placeholder={t('dayClose.choose.pickBranch')}
          options={access.activeBranches.map((b) => ({
            value: String(b._id),
            label: b.name,
            icon: <BranchDot colorClass={branchColorClass(b, access.branches)} />,
          }))}
          error={tried && error?.key === 'suppliers.pay.errors.branch' ? t(error.key) : undefined}
        />
      ) : (
        <div>
          <p className="text-body-sm font-medium text-fg">{t('suppliers.pay.branch')}</p>
          <p className="mt-1 flex min-h-touch items-center gap-2 text-body-sm">
            <BranchDot colorClass={branchColorClass(access.ownBranch?.id, access.branches)} />
            {access.ownBranch?.name || t('shell.yourBranch')}
          </p>
        </div>
      )}

      <TextArea label={t('suppliers.pay.note')} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />

      {!error && (
        <p className="rounded-md bg-fg/5 p-3 text-body-sm text-fg" data-testid="pay-after">
          {after > 0
            ? t('suppliers.pay.afterOwe', { amount: money(after) })
            : after < 0
              ? t('suppliers.pay.afterAhead', { amount: money(-after) })
              : t('suppliers.pay.afterClear')}
        </p>
      )}

      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>
          {t('stock.actions.goBack')}
        </Button>
        <Button type="submit" loading={pay.isPending}>
          {t('suppliers.pay.confirm')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** "Pay supplier": amount (up to what is owed unless paying in advance), branch, note. */
export default function PaySupplierDialog({ supplier, open, onOpenChange }) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t('suppliers.pay.title', { name: supplier?.name ?? '' })}>
        {open && supplier && <PayForm supplier={supplier} onDone={() => onOpenChange(false)} onCancel={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}
