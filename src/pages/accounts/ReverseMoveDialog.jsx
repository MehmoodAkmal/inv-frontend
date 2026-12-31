import { useTranslation } from 'react-i18next';
import { Button, Dialog, DialogContent, DialogFooter, FormError, Textarea } from '../../design-system';
import { StillNeeded, useForm } from '../../forms';
import { useCurrency } from '../../utils/currency';
import { Amount } from './LedgerFrame';
import { useReverseMove } from './ledgerQueries';
import { MAX_REASON, moveErrorInfo, moveTitleKey, reasonError } from './moveRules';
import { formatDay } from './ledgerRules';

function ReverseForm({ move, onDone, onCancel }) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const reverse = useReverseMove();
  const { field, handleSubmit, formError, formErrorRef, missingOf, submitting } = useForm({
    initialValues: { reason: '' },
    validate: (v) => {
      const e = reasonError(v.reason);
      return e ? { reason: e } : {};
    },
    onSubmit: async (v, { setFormError }) => {
      try {
        await reverse.mutateAsync({ id: move._id, reason: v.reason.trim() });
      } catch (err) {
        const info = moveErrorInfo(err);
        // Already reversed (maybe on another phone): nothing left to do, treat as done
        if (info?.code === 'MOVE_REVERSED') {
          onDone(move, { already: true });
          return;
        }
        if (info) {
          setFormError({ key: info.key });
          return;
        }
        throw err;
      }
      onDone(move, { already: false });
    },
  });

  const missing = missingOf({ reason: t('ledger.moves.reverse.reason') });
  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <div className="rounded-md bg-fg/5 p-3 text-body-sm" data-testid="reverse-summary">
        <p className="font-semibold text-fg">{t(moveTitleKey(move))}</p>
        <p className="text-muted">
          {formatDay(move.day, i18n.language)} · <Amount>{fmtCurr(move.amount, 2)}</Amount>
        </p>
      </div>
      <p className="text-body-sm text-muted">{t('ledger.moves.reverse.explain')}</p>
      <Textarea
        label={t('ledger.moves.reverse.reason')}
        hint={t('ledger.moves.reverse.reasonHint')}
        required
        maxLength={MAX_REASON}
        showCount
        {...field('reason')}
      />
      <FormError ref={formErrorRef} message={formError} />
      <DialogFooter>
        <StillNeeded names={missing} />
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          {t('ledger.moves.reverse.cancel')}
        </Button>
        <Button type="submit" variant="danger" loading={submitting} disabled={missing.length > 0}>
          {t('ledger.moves.reverse.confirm')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Reverse one move: asks why (3 to 300 characters), then confirms. move: null = closed. */
export default function ReverseMoveDialog({ move, onOpenChange, onDone }) {
  const { t } = useTranslation();
  return (
    <Dialog open={Boolean(move)} onOpenChange={onOpenChange}>
      <DialogContent title={t('ledger.moves.reverse.title')}>
        {move && <ReverseForm key={move._id} move={move} onDone={onDone} onCancel={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}
