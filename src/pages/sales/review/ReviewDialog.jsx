import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, DialogContent, DialogFooter, FormError, Textarea } from '../../../design-system';
import { formatQty } from '../../stock/stockShared';
import { countedLines, soldBeforeCount } from './reviewUtils';

/**
 * Confirm a decision on a flagged sale with an optional note.
 * choice: one of reviewChoices(sale), or null when closed. onConfirm(note) may return a promise.
 * formError / noteError: why the server refused it, shown inside the dialog.
 */
export default function ReviewDialog({ sale, choice, onOpenChange, onConfirm, loading, formError, noteError }) {
  const { t } = useTranslation();
  const [note, setNote] = useState('');
  const open = Boolean(choice);
  // Correcting the short part leaves the counted goods out: say so
  const text = choice === 'stock_corrected' && soldBeforeCount(sale) ? 'stock_corrected_counted' : choice;
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setNote('');
        onOpenChange(o);
      }}
    >
      <DialogContent
        title={choice ? t(`salesReview.confirm.${text}.title`) : ''}
        description={choice ? t(`salesReview.confirm.${text}.help`) : undefined}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onConfirm(note.trim());
          }}
        >
          {choice === 'stock_put_back' && (
            <ul className="mb-3 flex flex-col gap-1 rounded-md bg-fg/5 p-3 text-body-sm text-fg" data-testid="review-put-back">
              {countedLines(sale).map((l, i) => (
                <li key={`${l.itemId ?? l.itemName}-${i}`}>
                  <bdi className="font-semibold">{l.itemName}</bdi>
                  {': '}
                  {t('salesReview.putBackLine', { qty: formatQty(l.quantity) })}
                </li>
              ))}
            </ul>
          )}
          <Textarea
            label={t('salesReview.note')}
            hint={t('salesReview.noteHint')}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            rows={3}
            error={noteError}
          />
          <FormError className="mt-3" message={formError} />
          <DialogFooter>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              {t('stock.actions.goBack')}
            </Button>
            <Button type="submit" loading={loading} data-testid="review-confirm">
              {choice ? t(`salesReview.actions.${choice}`) : ''}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
