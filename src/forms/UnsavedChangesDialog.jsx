import { useTranslation } from 'react-i18next';
import { Button, Dialog, DialogContent, DialogFooter, FormError } from '../design-system';

/**
 * "Leave without saving?" for a page using useUnsavedChangesGuard.
 * Stay / Leave without saving / Save changes. A failed save keeps the dialog
 * open with the problem inline (`errorText`, or a general message).
 *
 *   <UnsavedChangesDialog guard={guard} count={dirtyCount} errorText={messageText(t, saveError)} />
 */
export default function UnsavedChangesDialog({ guard, count, errorText }) {
  const { t } = useTranslation();
  const { open, saving, error, stay, leave, saveAndLeave } = guard;
  const message = error ? errorText || t('validation.unexpected') : null;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !saving) stay();
      }}
    >
      <DialogContent
        title={t('common.unsaved.title')}
        description={t('common.unsaved.body', { count })}
      >
        <FormError message={message} />
        <DialogFooter className="flex-col-reverse sm:flex-row">
          <Button variant="secondary" disabled={saving} onClick={stay}>
            {t('common.unsaved.stay')}
          </Button>
          <Button variant="danger" disabled={saving} onClick={leave}>
            {t('common.unsaved.leave')}
          </Button>
          <Button loading={saving} onClick={saveAndLeave}>
            {t('common.unsaved.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
