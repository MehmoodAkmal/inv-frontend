import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, DialogContent, DialogFooter, FormError, MoneyInput, Textarea } from '../../design-system';
import { useForm } from '../../forms';
import { useCurrency } from '../../utils/currency';
import { Amount } from '../accounts/LedgerFrame';
import { useCreateWriteOff } from './writeOffQueries';
import { MAX_REASON, balanceAfter, buildBody, fullBalanceText, newIdempotencyKey, parseAmount, writeOffErrorInfo, writeOffErrors } from './writeOffRules';

const ltr = (text) => `⁦${text}⁩`; // amounts read left to right, also in Urdu

/**
 * The form. It is mounted only while the dialog is open, so the Idempotency-Key
 * made here lives exactly as long as one opening: it is KEPT when a request
 * fails (a retry cannot write off twice) and a new one is made on the next
 * opening, after success or Cancel (or when the server says it was used for
 * other details). Problems show inline, never in a toast.
 */
function WriteOffForm({ customer, onDone, onCancel }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const create = useCreateWriteOff();
  const keyRef = useRef(null);
  if (keyRef.current === null) keyRef.current = newIdempotencyKey();
  const balance = Number(customer.currentBalance) || 0;

  const { values, field, setValue, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: { amount: fullBalanceText(balance), reason: '' },
    validate: (v) => writeOffErrors(v, { balance }),
    onSubmit: async (v, { setFieldError, setFormError }) => {
      let result;
      try {
        result = await create.mutateAsync({ customerId: customer._id, body: buildBody(v), idempotencyKey: keyRef.current });
      } catch (err) {
        const info = writeOffErrorInfo(err, 'create');
        if (!info) throw err; // useForm maps errors{} (amount, reason) and the message
        if (info.newKey) keyRef.current = newIdempotencyKey();
        if (info.where === 'field') setFieldError(info.field, { key: info.key });
        else setFormError({ key: info.key });
        return;
      }
      onDone(result);
    },
  });

  const after = balanceAfter(balance, values.amount);
  const amount = parseAmount(values.amount);
  const confirmLabel =
    amount && amount > 0
      ? t('customers.writeOff.confirmAmount', { amount: ltr(fmtCurr(amount, 2)) })
      : t('customers.writeOff.confirm');

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <div className="rounded-md bg-fg/5 p-3 text-body-sm" data-testid="writeoff-summary">
        <p className="font-semibold text-fg">{customer.name}</p>
        <p className="text-muted">
          {t('customers.writeOff.owes')}: <Amount>{fmtCurr(balance, 2)}</Amount>
        </p>
      </div>
      <p className="text-body-sm text-muted" data-testid="writeoff-explain">
        {t('customers.writeOff.explain')}
      </p>

      <div className="flex flex-col gap-2">
        <MoneyInput label={t('customers.writeOff.amount')} required {...field('amount')} />
        <div>
          <Button variant="secondary" size="sm" onClick={() => setValue('amount', fullBalanceText(balance))} disabled={submitting}>
            {t('customers.writeOff.fullBalance')}
          </Button>
        </div>
        {after !== null && (
          <p role="status" className="text-caption text-muted" data-testid="writeoff-after">
            {t('customers.writeOff.balanceAfter', { amount: ltr(fmtCurr(after, 2)) })}
          </p>
        )}
      </div>

      <Textarea
        label={t('customers.writeOff.reason')}
        hint={t('customers.writeOff.reasonHint')}
        required
        maxLength={MAX_REASON}
        showCount
        {...field('reason')}
      />
      <p className="text-caption text-muted">{t('customers.writeOff.laterHint')}</p>

      <FormError ref={formErrorRef} message={formError} />
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          {t('customers.writeOff.cancel')}
        </Button>
        <Button type="submit" variant="danger" loading={submitting}>
          {confirmLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Write off (part of) a customer's balance. customer: { _id, name, currentBalance } or null = closed.
 * onDone({ writeOff, currentBalance }) after it worked. Owner only: the caller decides who sees it.
 */
export default function WriteOffDialog({ customer, onOpenChange, onDone }) {
  const { t } = useTranslation();
  return (
    <Dialog open={Boolean(customer)} onOpenChange={onOpenChange}>
      <DialogContent title={t('customers.writeOff.title')}>
        {customer && <WriteOffForm key={customer._id} customer={customer} onDone={onDone} onCancel={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}
