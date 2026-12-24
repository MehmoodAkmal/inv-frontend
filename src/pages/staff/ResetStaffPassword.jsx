import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { resetStaffPassword } from '../../services/staffService';
import ResetPasswordDialog from '../auth/ResetPasswordDialog';
import LoginDetailsDialog from '../superadmin/clients/LoginDetailsDialog';

const nameOf = (s) => `${s?.firstName ?? ''} ${s?.lastName ?? ''}`.trim() || s?.email || '';

/**
 * The owner gives a manager or cashier a new temporary password: confirm, then
 * the sign in details shown once. `staff` is the person picked in the list, or
 * null; onOutOfDate() asks for the list again when the server knows better.
 * The password lives only in this component's state, until the dialog closes.
 */
export default function ResetStaffPassword({ staff, onClose, onOutOfDate }) {
  const { t } = useTranslation();
  const [details, setDetails] = useState(null);
  const name = nameOf(staff);

  const errorText = (err) => {
    if (err?.isAxiosError && !err.response) return t('staffForms.resetPassword.noAnswer');
    const status = err?.response?.status;
    if (status === 404 || status === 409) onOutOfDate?.();
    if (err?.response?.data?.code === 'STAFF_INACTIVE') return t('staffForms.resetPassword.inactive');
    if (status === 404) return t('staffForms.resetPassword.notFound');
    return t('staffForms.resetPassword.failed');
  };

  return (
    <>
      <ResetPasswordDialog
        open={Boolean(staff)}
        onOpenChange={(open) => !open && onClose()}
        title={t('staffForms.resetPassword.title', { name })}
        description={t('staffForms.resetPassword.body', { name })}
        confirmLabel={t('staffForms.resetPassword.confirm')}
        request={() => resetStaffPassword(staff._id)}
        onReset={(data) =>
          setDetails({
            kind: 'staffReset',
            name: nameOf(data.staff) || name,
            email: data.staff?.email ?? staff.email,
            password: data.temporaryPassword,
          })
        }
        errorText={errorText}
      >
        <p className="text-body-sm text-fg">{t('staffForms.resetPassword.unsent', { name })}</p>
      </ResetPasswordDialog>
      <LoginDetailsDialog details={details} onClose={() => setDetails(null)} />
    </>
  );
}
