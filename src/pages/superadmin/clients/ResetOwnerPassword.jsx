import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, DialogContent, DialogFooter } from '../../../design-system';
import { resetOwnerPassword } from '../../../services/organizationService';

/**
 * "Reset owner password" with a confirm step. onReset({ owner, temporaryPassword })
 * opens the show-once sign in details.
 */
export default function ResetOwnerPassword({ organizationId, onReset }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const changeOpen = (next) => {
    setOpen(next);
    if (!next) setError('');
  };

  const confirm = async () => {
    setSaving(true);
    setError('');
    try {
      const res = await resetOwnerPassword(organizationId);
      setOpen(false);
      onReset(res?.data?.data);
    } catch (err) {
      setError(err.response?.data?.message || t('clients.reset.failed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => changeOpen(true)}>
        {t('clients.reset.button')}
      </Button>
      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent title={t('clients.reset.title')} description={t('clients.reset.body')}>
          {error && (
            <p
              role="alert"
              className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2.5 text-body-sm font-medium text-danger"
            >
              {error}
            </p>
          )}
          <DialogFooter>
            <Button variant="secondary" onClick={() => changeOpen(false)}>
              {t('clients.cancel')}
            </Button>
            <Button variant="danger" loading={saving} onClick={confirm}>
              {t('clients.reset.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
