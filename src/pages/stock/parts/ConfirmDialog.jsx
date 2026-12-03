import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, DialogContent, DialogFooter } from '../../../design-system';
import TextArea from './TextArea';

/**
 * Yes / no question with an optional reason box.
 * onConfirm(reason) may return a promise; the dialog stays open while it runs.
 */
export default function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  variant = 'danger',
  reasonLabel,
  reasonRequired = false,
  loading = false,
  onConfirm,
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const missing = reasonRequired && !reason.trim();

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setReason('');
          setTried(false);
        }
        onOpenChange(o);
      }}
    >
      <DialogContent title={title} description={description}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (missing) return;
            onConfirm(reason.trim());
          }}
        >
          {reasonLabel && (
            <TextArea
              label={reasonLabel}
              required={reasonRequired}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
              error={tried && missing ? t('stock.errors.reasonRequired') : undefined}
            />
          )}
          <DialogFooter>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              {t('stock.actions.goBack')}
            </Button>
            <Button type="submit" variant={variant} loading={loading}>
              {confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
