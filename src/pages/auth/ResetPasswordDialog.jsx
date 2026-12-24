import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, DialogContent, DialogFooter, FormError } from '../../design-system';

/**
 * The confirm step before a password reset, for an owner (Super Admin) and for
 * a manager or cashier (Team page).
 * request() does the reset and returns the axios response; onReset(data) gets
 * { …person, temporaryPassword } to show once. The answer is handed over, never
 * kept here or in the query cache. errorText(err) is the message to show.
 */
export default function ResetPasswordDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  request,
  onReset,
  errorText,
  children,
}) {
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const changeOpen = (next) => {
    // The reset is already on its way: stay open so its answer is always shown
    if (saving) return;
    setError('');
    onOpenChange(next);
  };

  const confirm = async () => {
    setSaving(true);
    setError('');
    try {
      const res = await request();
      const data = res?.data?.data;
      if (!data?.temporaryPassword) throw new Error('No temporary password in the answer');
      onOpenChange(false);
      onReset(data);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent title={title} description={description}>
        {children}
        <FormError message={error} className={children ? 'mt-3' : undefined} />
        <DialogFooter>
          <Button variant="secondary" disabled={saving} onClick={() => changeOpen(false)}>
            {t('common.cancel')}
          </Button>
          <Button variant="danger" loading={saving} onClick={confirm}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
