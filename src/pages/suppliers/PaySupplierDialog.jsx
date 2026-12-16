import { useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import {
  BranchDot,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogFooter,
  FormError,
  MoneyInput,
  Select,
  Textarea,
  branchColorClass,
} from '../../design-system';
import { maxLen, useForm } from '../../forms';
import { paySupplier } from '../../services/supplierService';
import { accountField } from '../../services/moneyAccountService';
import MoneyAccountPicker from '../accounts/MoneyAccountPicker';
import { newIdempotencyKey, unwrap } from '../stock/stockShared';
import { useMoney } from '../dayclose/useMoney';
import { useSupplierAccess } from './useSupplierAccess';
import { balanceAfterPayment, validatePayment } from './supplierUtils';
import { refreshSuppliers } from './supplierQueries';
import { noticeIfSavedLate, savedEntry } from '../dayclose/afterCloseNotice';

const noteRule = maxLen(500);
// The server calls the tick box allowAdvance.
const FIELD_MAP = { allowAdvance: 'advance' };

function PayForm({ supplier, onDone, onCancel }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const money = useMoney();
  const access = useSupplierAccess();
  const owed = Number(supplier.currentBalance) || 0;
  const keyRef = useRef(null); // one key per payment attempt; kept when the same attempt is retried

  const initialBranch = () => {
    if (!access.isOwner) return access.ownBranch?.id ?? '';
    const top = access.selectedBranchId;
    if (top && top !== 'all' && access.activeBranches.some((b) => String(b._id) === top))
      return top;
    return access.activeBranches.length === 1 ? String(access.activeBranches[0]._id) : '';
  };

  // Staff always pay from their own branch (the server sets it), so only the owner picks one
  const validate = (values) => {
    const errors = {};
    const amountError = validatePayment({ amount: values.amount, owed, advance: values.advance });
    if (amountError) {
      errors.amount =
        amountError.values?.owed !== undefined
          ? { key: amountError.key, values: { owed: money(amountError.values.owed) } }
          : amountError.key;
    }
    if (access.isOwner && !values.branchId) errors.branchId = 'suppliers.pay.errors.branch';
    const noteError = noteRule(values.note);
    if (noteError) errors.note = noteError;
    return errors;
  };

  const { values, field, setValue, handleSubmit, formError, formErrorRef, submitting, isValid } = useForm({
    initialValues: {
      amount: owed > 0 ? String(owed) : '',
      advance: owed <= 0,
      branchId: initialBranch(),
      note: '',
      moneyAccountId: '',
    },
    validate,
    fieldMap: FIELD_MAP,
    onSubmit: async (v, { setFieldError }) => {
      if (!keyRef.current) keyRef.current = newIdempotencyKey();
      let saved;
      try {
        saved = await paySupplier(
          supplier._id,
          {
            amount: Number(v.amount),
            ...(access.isOwner ? { branchId: v.branchId } : {}),
            ...(v.note.trim() ? { note: v.note.trim() } : {}),
            ...(v.advance ? { allowAdvance: true } : {}),
            ...accountField('moneyAccountId', v.moneyAccountId),
          },
          keyRef.current
        ).then(unwrap);
      } catch (err) {
        // The server's overpayment rule (the balance changed meanwhile): say it simply, under the amount
        const data = err?.response?.data;
        if (data?.code === 'BUSINESS_RULE' && data?.errors?.amount) {
          setFieldError('amount', {
            key: 'suppliers.pay.errors.overpaidNow',
            text: data.errors.amount,
          });
          return;
        }
        throw err;
      }
      keyRef.current = null;
      toast.success(
        t('suppliers.toast.paid', { amount: money(Number(v.amount)), name: supplier.name })
      );
      noticeIfSavedLate(savedEntry(saved)); // data: { entry, currentBalance }
      refreshSuppliers(qc);
      onDone();
    },
  });

  // Changing the amount, the tick box or the branch makes it a new attempt (new key)
  const keyed = (name) => {
    const props = field(name);
    return {
      ...props,
      onChange: (v) => {
        keyRef.current = null;
        props.onChange(v);
      },
    };
  };

  const amount = keyed('amount');
  // Checkbox takes `checked`, Select takes `onValueChange`; the rest goes straight through
  const { value: advanceValue, ...advanceProps } = keyed('advance');
  const { value: _branchValue, onChange: onBranchValue, ...branchProps } = keyed('branchId');
  // Each branch has its own accounts: a new branch starts again from its drawer
  const onBranch = (v) => {
    onBranchValue(v);
    setValue('moneyAccountId', '');
  };
  const payBranchId = access.isOwner ? values.branchId : access.ownBranch?.id;
  const after = balanceAfterPayment(owed, Number(values.amount) || 0);

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <p className="text-body-sm text-muted">
        {owed > 0
          ? t('suppliers.pay.owedNow', { amount: money(owed) })
          : owed < 0
            ? t('suppliers.pay.aheadNow', { amount: money(-owed) })
            : t('suppliers.pay.nothingNow')}
      </p>
      <MoneyInput label={t('suppliers.pay.amount')} required autoFocus {...amount} />
      <Checkbox
        label={t('suppliers.pay.advance')}
        hint={t('suppliers.pay.advanceHint')}
        checked={advanceValue}
        {...advanceProps}
      />

      {access.isOwner ? (
        <Select
          label={t('suppliers.pay.branch')}
          hint={t('suppliers.pay.branchHint')}
          required
          value={values.branchId || undefined}
          onValueChange={onBranch}
          placeholder={t('dayClose.choose.pickBranch')}
          options={access.activeBranches.map((b) => ({
            value: String(b._id),
            label: b.name,
            icon: <BranchDot colorClass={branchColorClass(b, access.branches)} />,
          }))}
          {...branchProps}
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

      <MoneyAccountPicker
        branchId={payBranchId}
        label={t('moneyAccounts.picker.paidFrom')}
        {...keyed('moneyAccountId')}
      />

      <Textarea label={t('suppliers.pay.note')} maxLength={500} {...field('note')} />

      {isValid && (
        <p className="rounded-md bg-fg/5 p-3 text-body-sm text-fg" data-testid="pay-after">
          {after > 0
            ? t('suppliers.pay.afterOwe', { amount: money(after) })
            : after < 0
              ? t('suppliers.pay.afterAhead', { amount: money(-after) })
              : t('suppliers.pay.afterClear')}
        </p>
      )}

      <FormError ref={formErrorRef} message={formError} />
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>
          {t('stock.actions.goBack')}
        </Button>
        <Button type="submit" loading={submitting}>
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
        {open && supplier && (
          <PayForm
            supplier={supplier}
            onDone={() => onOpenChange(false)}
            onCancel={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
