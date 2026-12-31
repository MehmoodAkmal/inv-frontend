import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, Dialog, DialogContent, DialogFooter, FormError, Textarea } from '../../design-system';
import { ALREADY_SAVED, StillNeeded, useForm, useSaveOnce } from '../../forms';
import { reversePayment } from '../../services/paymentService';
import { useCurrency } from '../../utils/currency';
import { formatDateTime } from '../../utils/dates';
import { noticeIfSavedLate } from '../dayclose/afterCloseNotice';
import { isolate } from '../dayclose/closeShare';
import { refreshAfterPaymentUndo } from './undoQueries';
import { REASON_MAX, reasonRule, undoErrorKey } from './undoRules';

/**
 * Asks before a customer payment is undone, and why. payment: a "payment" row
 * of the customer's entries. onDone(data) gets the server's answer, or null
 * when it was already undone (on another phone, or by an earlier try).
 * inDialog: the buttons become the dialog's fixed footer (not in a page).
 */
export function UndoPaymentForm({ payment, customerName, onDone, onCancel, onRefresh, inDialog = false }) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const qc = useQueryClient();
  const reload = () => {
    refreshAfterPaymentUndo(qc);
    onRefresh();
  };
  const once = useSaveOnce({ refresh: reload });
  const finish = (data) => {
    toast.success(t(data ? 'undo.payment.done' : 'undo.payment.already'));
    noticeIfSavedLate(data?.reversal);
    onDone(data);
    reload();
  };
  const { field, handleSubmit, formError, formErrorRef, missingOf, submitting } = useForm({
    initialValues: { reason: '' },
    validate: { reason: reasonRule },
    onSubmit: async ({ reason }, { setFormError }) => {
      let res;
      try {
        res = await once.send((key) => reversePayment(payment._id, { reason: reason.trim() }, key));
      } catch (err) {
        if (err?.response?.data?.code === 'ALREADY_REVERSED') {
          finish(null);
          return;
        }
        const key = undoErrorKey(err, 'payment');
        if (!key) throw err;
        setFormError(key);
        return;
      }
      // This form is about one payment: an earlier try with another reason did undo it
      finish(res === ALREADY_SAVED ? null : (res?.data?.data ?? null));
    },
  });

  const missing = missingOf({ reason: t('undo.reason') });
  const Row = inDialog ? DialogFooter : 'div';
  const rowClass = inDialog ? undefined : 'flex flex-wrap justify-end gap-2';

  const amount = isolate(fmtCurr(payment.amount));
  const summary = (
    <div className="rounded-md bg-fg/5 p-3 text-body-sm" data-testid="undo-payment-summary">
      <p className="font-semibold text-fg">{customerName}</p>
      <p className="text-muted">
        {formatDateTime(payment.createdAt, i18n.language)} · <bdi dir="ltr" className="money font-semibold text-fg">{fmtCurr(payment.amount)}</bdi>
      </p>
    </div>
  );

  // The part paid with a credit sale belongs to that sale
  if (payment.atSale) {
    return (
      <div className="flex flex-col gap-4">
        {summary}
        <p className="text-body-sm text-fg">{t('undo.errors.PAID_AT_SALE')}</p>
        <Row className={rowClass}>
          <StillNeeded names={missing} />
          <Button variant="secondary" onClick={onCancel}>
            {t('undo.back')}
          </Button>
        </Row>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      {summary}
      <ul className="list-disc space-y-1 ps-5 text-body-sm text-fg">
        <li>{t('undo.payment.money', { amount })}</li>
        <li>{t('undo.payment.owes', { name: customerName, amount })}</li>
        <li>{t('undo.payment.stays')}</li>
      </ul>
      <Textarea
        label={t('undo.reason')}
        hint={t('undo.payment.reasonHint')}
        required
        maxLength={REASON_MAX}
        {...field('reason')}
      />
      <FormError ref={formErrorRef} message={formError} />
      <Row className={rowClass}>
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          {t('undo.back')}
        </Button>
        <Button type="submit" variant="danger" loading={submitting} disabled={missing.length > 0}>
          {t('undo.payment.confirm')}
        </Button>
      </Row>
    </form>
  );
}

/** The same in a dialog; closed while payment is null. */
export default function UndoPaymentDialog({ payment, onClose, ...props }) {
  const { t } = useTranslation();
  return (
    <Dialog open={Boolean(payment)} onOpenChange={(o) => !o && onClose()}>
      {payment && (
        <DialogContent title={t('undo.payment.title')}>
          <UndoPaymentForm inDialog key={payment._id} payment={payment} onCancel={onClose} {...props} />
        </DialogContent>
      )}
    </Dialog>
  );
}
