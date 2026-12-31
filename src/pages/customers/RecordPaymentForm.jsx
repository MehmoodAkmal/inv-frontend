import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, DialogFooter, FormError, Input, MoneyInput, NativeSelect } from '../../design-system';
import { ALREADY_SAVED, AlreadySaved, StillNeeded, required, useForm, useSaveOnce, validateWith } from '../../forms';
import { accountField } from '../../services/moneyAccountService';
import { recordPayment } from '../../services/paymentService';
import { useCurrency } from '../../utils/currency';
import MoneyAccountPicker from '../accounts/MoneyAccountPicker';
import CollectCustomerPicker from './CollectCustomerPicker';
import { asCollectRow, isNotShared } from './collectRules';
import { noteRule, overpaymentMessage, paymentAmountRule } from './customerFormRules';
import { useBalanceToCollect } from './useCollectCustomer';

/**
 * Record a payment from any customer of the shop: who is paying, the balance
 * now, then the amount. The branch is the one that gets the money: staff always
 * their own; for the owner it starts as the customer's branch (the only one
 * allowed when branches do not share customers) and can be changed.
 *
 * Errors show under the field (overpayment under Amount) or in FormError above
 * the buttons; only success is a toast (done by onDone).
 *
 * customer: the row "Pay" was pressed on, or null. knownRows: the customers on the page.
 */
export default function RecordPaymentForm({ customer, knownRows, branches, isAdmin, allowedBranchId, onDone, onRefresh, onCancel }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const once = useSaveOnce({ refresh: onRefresh }); // one key as long as the form is open
  const [picked, setPicked] = useState(() => (customer ? asCollectRow(customer) : null));
  const collect = useBalanceToCollect(picked);
  const { balance } = collect;
  const active = branches.filter((b) => b.isActive);
  const branchOf = (row) => (active.some((b) => b._id === row?.branch?._id) ? row.branch._id : '');

  const { values, field, setValue, setValues, handleSubmit, formError, formErrorRef, missingOf, submitting } = useForm({
    initialValues: {
      branchId: isAdmin ? branchOf(picked) : (allowedBranchId ?? ''),
      customerId: picked?._id ?? '',
      amount: '',
      note: '',
      moneyAccountId: '',
    },
    validate: validateWith({
      ...(isAdmin ? { branchId: [required()] } : {}),
      customerId: [required()],
      ...(picked ? { amount: paymentAmountRule(balance, fmtCurr) } : {}),
      note: noteRule,
    }),
    onSubmit: async (v, { setFieldError }) => {
      let res;
      try {
        const body = {
          branchId: v.branchId || allowedBranchId,
          customerId: v.customerId,
          amount: Number(v.amount),
          referenceSaleId: null,
          note: v.note || null,
          ...accountField('moneyAccountId', v.moneyAccountId),
        };
        res = await once.send((key) => recordPayment(body, key));
      } catch (err) {
        const over = overpaymentMessage(err, fmtCurr);
        if (over) {
          setFieldError('amount', over);
          collect.refresh(); // someone else took money meanwhile
          return;
        }
        if (isAdmin && isNotShared(err) && collect.branch?.name) {
          setFieldError('branchId', { key: 'paymentsPage.form.notSharedBranch', values: { branch: collect.branch.name } });
          return;
        }
        throw err;
      }
      if (res === ALREADY_SAVED) return;
      onDone(res?.data?.data, picked); // data: { entry, currentBalance, customerBalanceAt }
    },
  });

  const pick = (row) => {
    setPicked(row);
    setValue('customerId', row?._id ?? '');
    setValue('amount', '');
    if (isAdmin && row) setValues({ branchId: branchOf(row), moneyAccountId: '' });
  };

  const branchField = field('branchId');
  const customerField = field('customerId');
  const canPay = balance > 0;

  const missing = missingOf({
    customerId: t('paymentsPage.form.customer'),
    branchId: t('paymentsPage.form.branch'),
    // Off until a customer who owes something is chosen
    ...(canPay ? { amount: t('paymentsPage.form.amount') } : {}),
  });
  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <CollectCustomerPicker
        value={picked}
        onChange={pick}
        collect={collect}
        knownRows={knownRows}
        showBranch={branches.length > 1}
        error={customerField.error}
        inputRef={customerField.ref}
      />

      {isAdmin ? (
        <NativeSelect
          label={t('paymentsPage.form.branch')}
          hint={active.length > 1 ? t('paymentsPage.form.branchHint') : undefined}
          required
          placeholder={t('paymentsPage.form.selectBranch')}
          options={active.map((b) => ({ value: b._id, label: b.name }))}
          {...branchField}
          onChange={(id) => {
            branchField.onChange(id);
            setValue('moneyAccountId', '');
          }}
        />
      ) : (
        <Input
          label={t('paymentsPage.form.branch')}
          value={branches.find((b) => b._id === allowedBranchId)?.name ?? '—'}
          disabled
          readOnly
        />
      )}

      <MoneyInput
        label={t('paymentsPage.form.amount')}
        hint={picked ? undefined : t('paymentsPage.form.customerFirst')}
        required
        placeholder="0.00"
        disabled={!canPay}
        {...field('amount')}
      />

      <MoneyAccountPicker
        showWhenEmpty
        branchId={values.branchId || allowedBranchId}
        label={t('moneyAccounts.picker.receivedIn')}
        {...field('moneyAccountId')}
      />

      <Input label={t('paymentsPage.form.note')} maxLength={500} placeholder={t('paymentsPage.form.optional')} {...field('note')} />

      <AlreadySaved once={once} onFinish={onCancel} onAnother={handleSubmit} />
      <FormError ref={formErrorRef} message={formError} />
      <DialogFooter>
        <StillNeeded names={missing} />
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          {t('paymentsPage.form.cancel')}
        </Button>
        <Button type="submit" loading={submitting} disabled={missing.length > 0 || Boolean(once.saved) || (Boolean(picked) && !canPay)}>
          {t('paymentsPage.form.record')}
        </Button>
      </DialogFooter>
    </form>
  );
}
