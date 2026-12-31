import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, DialogContent, DialogFooter, FormError } from '../../../design-system';
import { StillNeeded } from '../../../forms';
import TextArea from './TextArea';

/**
 * Yes / no question with an optional reason box, and `children` (e.g. a warning) above it.
 * onConfirm(reason) may return a promise; the dialog stays open while it runs.
 * If the request fails, the caller passes `error` (shown above the buttons) and/or
 * `reasonError` (shown under the reason box), already translated.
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
  error,
  reasonError,
  onConfirm,
  children,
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
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (missing) return;
            onConfirm(reason.trim());
          }}
        >
          {children}
          {reasonLabel && (
            <TextArea
              label={reasonLabel}
              required={reasonRequired}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
              error={tried && missing ? t('stock.errors.reasonRequired') : reasonError}
            />
          )}
          <FormError message={error} className={reasonLabel ? 'mt-3' : undefined} />
          <DialogFooter>
            {reasonRequired && <StillNeeded names={missing ? [reasonLabel] : []} />}
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              {t('stock.actions.goBack')}
            </Button>
            <Button type="submit" variant={variant} loading={loading} disabled={missing}>
              {confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
