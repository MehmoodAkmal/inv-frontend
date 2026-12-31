import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, DialogContent, DialogFooter, FormError, MoneyInput, Textarea } from '../../design-system';
import { ALREADY_SAVED, AlreadySaved, StillNeeded, useForm, useSaveOnce } from '../../forms';
import { useCurrency } from '../../utils/currency';
import { Amount } from '../accounts/LedgerFrame';
import { refreshAfterWriteOff, useCreateWriteOff } from './writeOffQueries';
import { MAX_REASON, balanceAfter, buildBody, fullBalanceText, parseAmount, writeOffErrorInfo, writeOffErrors } from './writeOffRules';

const ltr = (text) => `⁦${text}⁩`; // amounts read left to right, also in Urdu

/**
 * The form. It is mounted only while the dialog is open, so the Idempotency-Key
 * of useSaveOnce lives exactly as long as one opening, also when a request
 * fails or the amount changes (a retry cannot write off twice).
 * Problems show inline, never in a toast.
 */
function WriteOffForm({ customer, onDone, onRefresh, onCancel }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const create = useCreateWriteOff();
  const qc = useQueryClient();
  const once = useSaveOnce({
    refresh: () => {
      refreshAfterWriteOff(qc);
      onRefresh?.();
    },
  });
  const balance = Number(customer.currentBalance) || 0;

  const { values, field, setValue, handleSubmit, formError, formErrorRef, missingOf, submitting } = useForm({
    initialValues: { amount: fullBalanceText(balance), reason: '' },
    validate: (v) => writeOffErrors(v, { balance }),
    onSubmit: async (v, { setFieldError, setFormError }) => {
      let result;
      try {
        result = await once.send((key) => create.mutateAsync({ customerId: customer._id, body: buildBody(v), idempotencyKey: key }));
      } catch (err) {
        const info = writeOffErrorInfo(err, 'create');
        if (!info) throw err; // useForm maps errors{} (amount, reason) and the message
        if (info.where === 'field') setFieldError(info.field, { key: info.key });
        else setFormError({ key: info.key });
        return;
      }
      if (result === ALREADY_SAVED) return;
      onDone(result);
    },
  });

  const after = balanceAfter(balance, values.amount);
  const amount = parseAmount(values.amount);
  const confirmLabel =
    amount && amount > 0
      ? t('customers.writeOff.confirmAmount', { amount: ltr(fmtCurr(amount, 2)) })
      : t('customers.writeOff.confirm');

  const missing = missingOf({ amount: t('customers.writeOff.amount'), reason: t('customers.writeOff.reason') });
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

      <AlreadySaved once={once} onFinish={onCancel} onAnother={handleSubmit} />
      <FormError ref={formErrorRef} message={formError} />
      <DialogFooter>
        <StillNeeded names={missing} />
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          {t('customers.writeOff.cancel')}
        </Button>
        <Button type="submit" variant="danger" loading={submitting} disabled={missing.length > 0 || Boolean(once.saved)}>
          {confirmLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Write off (part of) a customer's balance. customer: { _id, name, currentBalance } or null = closed.
 * onDone({ writeOff, currentBalance }) after it worked. onRefresh() when it closes and may have worked. Owner only: the caller decides who sees it.
 */
export default function WriteOffDialog({ customer, onOpenChange, onDone, onRefresh }) {
  const { t } = useTranslation();
  return (
    <Dialog open={Boolean(customer)} onOpenChange={onOpenChange}>
      <DialogContent title={t('customers.writeOff.title')}>
        {customer && <WriteOffForm key={customer._id} customer={customer} onDone={onDone} onRefresh={onRefresh} onCancel={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}
