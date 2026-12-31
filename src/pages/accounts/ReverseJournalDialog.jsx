import { useTranslation } from 'react-i18next';
import { Button, Dialog, DialogContent, DialogFooter, FormError, Textarea } from '../../design-system';
import { StillNeeded, useForm } from '../../forms';
import { useCurrency } from '../../utils/currency';
import { Amount } from './LedgerFrame';
import { useReverseJournal } from './ledgerQueries';
import { MAX_REVERSE_REASON, journalErrorInfo, reverseReasonError } from './journalRules';
import { formatDay } from './ledgerRules';

function ReverseForm({ journal, copy, onDone, onCancel }) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const reverse = useReverseJournal();
  const { field, handleSubmit, formError, formErrorRef, missingOf, submitting } = useForm({
    initialValues: { reason: '' },
    validate: (v) => {
      const e = reverseReasonError(v.reason);
      return e ? { reason: e } : {};
    },
    onSubmit: async (v, { setFormError }) => {
      try {
        await reverse.mutateAsync({ id: journal._id, reason: v.reason.trim() });
      } catch (err) {
        const info = journalErrorInfo(err);
        // Already reversed (maybe on another phone): nothing left to do, treat as done
        if (info?.code === 'JOURNAL_REVERSED') {
          onDone(journal, { already: true });
          return;
        }
        if (info) {
          setFormError({ key: info.key });
          return;
        }
        throw err; // useForm shows the server's message inline
      }
      onDone(journal, { already: false });
    },
  });

  const missing = missingOf({ reason: t('ledger.journal.reverse.reason') });
  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <div className="rounded-md bg-fg/5 p-3 text-body-sm" data-testid="reverse-summary">
        <p className="font-semibold text-fg">{journal.reason}</p>
        <p className="text-muted">
          {formatDay(journal.day, i18n.language)} · <Amount>{fmtCurr(journal.totalAmount, 2)}</Amount>
        </p>
      </div>
      <p className="text-body-sm text-muted">{t('ledger.journal.reverse.explain')}</p>
      <p className="text-caption text-muted">{t('ledger.journal.reverse.sameDay')}</p>
      <Textarea
        label={t('ledger.journal.reverse.reason')}
        hint={t('ledger.journal.reverse.reasonHint')}
        required
        maxLength={MAX_REVERSE_REASON}
        showCount
        {...field('reason')}
      />
      <FormError ref={formErrorRef} message={formError} />
      <DialogFooter>
        <StillNeeded names={missing} />
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          {t('ledger.journal.reverse.cancel')}
        </Button>
        <Button type="submit" variant="danger" loading={submitting} disabled={missing.length > 0}>
          {t(copy ? 'ledger.journal.reverse.confirmCopy' : 'ledger.journal.reverse.confirm')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Reverse one manual entry: asks why (3 to 300 characters), then confirms. journal: null = closed. */
export default function ReverseJournalDialog({ journal, copy = false, onOpenChange, onDone }) {
  const { t } = useTranslation();
  return (
    <Dialog open={Boolean(journal)} onOpenChange={onOpenChange}>
      <DialogContent title={t(copy ? 'ledger.journal.reverse.titleCopy' : 'ledger.journal.reverse.title')}>
        {journal && <ReverseForm key={journal._id} journal={journal} copy={copy} onDone={onDone} onCancel={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}
