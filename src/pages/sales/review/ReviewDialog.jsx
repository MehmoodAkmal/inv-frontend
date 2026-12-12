import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, DialogContent, DialogFooter, FormError, Textarea } from '../../../design-system';

/**
 * Confirm a decision on a flagged sale with an optional note.
 * resolution: 'stock_corrected' | 'accepted'. onConfirm(note) may return a promise.
 * formError / noteError: why the server refused it, shown inside the dialog.
 */
export default function ReviewDialog({ resolution, onOpenChange, onConfirm, loading, formError, noteError }) {
  const { t } = useTranslation();
  const [note, setNote] = useState('');
  const open = Boolean(resolution);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setNote('');
        onOpenChange(o);
      }}
    >
      <DialogContent
        title={resolution ? t(`salesReview.confirm.${resolution}.title`) : ''}
        description={resolution ? t(`salesReview.confirm.${resolution}.help`) : undefined}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onConfirm(note.trim());
          }}
        >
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
              {resolution ? t(`salesReview.actions.${resolution}`) : ''}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
