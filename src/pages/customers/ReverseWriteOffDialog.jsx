import { useTranslation } from 'react-i18next';
import { Button, Dialog, DialogContent, DialogFooter, FormError, Textarea } from '../../design-system';
import { StillNeeded, useForm } from '../../forms';
import { useCurrency } from '../../utils/currency';
import { Amount } from '../accounts/LedgerFrame';
import { formatDay } from '../accounts/ledgerRules';
import { useReverseWriteOff } from './writeOffQueries';
import { MAX_REVERSE_REASON, reasonError, writeOffErrorInfo } from './writeOffRules';

function ReverseForm({ writeOff, onDone, onCancel }) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const reverse = useReverseWriteOff();
  const { field, handleSubmit, formError, formErrorRef, missingOf, submitting } = useForm({
    initialValues: { reason: '' },
    validate: (v) => {
      const e = reasonError(v.reason, MAX_REVERSE_REASON);
      return e ? { reason: e } : {};
    },
    onSubmit: async (v, { setFormError }) => {
      try {
        await reverse.mutateAsync({ id: writeOff._id, reason: v.reason.trim() });
      } catch (err) {
        const info = writeOffErrorInfo(err, 'reverse');
        // Already reversed (maybe on another phone): nothing left to do, treat as done
        if (info?.code === 'WRITEOFF_REVERSED') {
          onDone(writeOff, { already: true });
          return;
        }
        if (info) {
          setFormError({ key: info.key });
          return;
        }
        throw err;
      }
      onDone(writeOff, { already: false });
    },
  });

  const missing = missingOf({ reason: t('customers.writeOffs.reverse.reason') });
  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <div className="rounded-md bg-fg/5 p-3 text-body-sm" data-testid="reverse-writeoff-summary">
        <p className="font-semibold text-fg">{writeOff.customerName}</p>
        <p className="text-muted">
          {formatDay(writeOff.createdAt, i18n.language)} · <Amount>{fmtCurr(writeOff.amount, 2)}</Amount>
        </p>
      </div>
      <p className="text-body-sm text-muted">{t('customers.writeOffs.reverse.explain')}</p>
      <Textarea
        label={t('customers.writeOffs.reverse.reason')}
        hint={t('customers.writeOffs.reverse.reasonHint')}
        required
        maxLength={MAX_REVERSE_REASON}
        showCount
        {...field('reason')}
      />
      <FormError ref={formErrorRef} message={formError} />
      <DialogFooter>
        <StillNeeded names={missing} />
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          {t('customers.writeOffs.reverse.cancel')}
        </Button>
        <Button type="submit" variant="danger" loading={submitting} disabled={missing.length > 0}>
          {t('customers.writeOffs.reverse.confirm')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Reverse one write-off: asks why (3 to 300 characters), then confirms. writeOff: null = closed. */
export default function ReverseWriteOffDialog({ writeOff, onOpenChange, onDone }) {
  const { t } = useTranslation();
  return (
    <Dialog open={Boolean(writeOff)} onOpenChange={onOpenChange}>
      <DialogContent title={t('customers.writeOffs.reverse.title')}>
        {writeOff && <ReverseForm key={writeOff._id} writeOff={writeOff} onDone={onDone} onCancel={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}
