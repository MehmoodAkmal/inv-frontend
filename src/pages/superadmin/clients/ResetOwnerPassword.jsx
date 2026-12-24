import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../design-system';
import { resetOwnerPassword } from '../../../services/organizationService';
import ResetPasswordDialog from '../../auth/ResetPasswordDialog';

/**
 * "Reset owner password" with a confirm step. onReset({ owner, temporaryPassword })
 * opens the show-once sign in details.
 */
export default function ResetOwnerPassword({ organizationId, onReset }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        {t('clients.reset.button')}
      </Button>
      <ResetPasswordDialog
        open={open}
        onOpenChange={setOpen}
        title={t('clients.reset.title')}
        description={t('clients.reset.body')}
        confirmLabel={t('clients.reset.confirm')}
        request={() => resetOwnerPassword(organizationId)}
        onReset={onReset}
        errorText={(err) => err.response?.data?.message || t('clients.reset.failed')}
      />
    </>
  );
}
