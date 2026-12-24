import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../../stock/parts/ConfirmDialog';

/**
 * Asked before signing out while this person still has unsent sales here
 * (count = waiting + needs attention). The sales stay saved on the device.
 */
export default function SignOutDialog({ open, onOpenChange, count, onConfirm }) {
  const { t } = useTranslation();
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('counter.signOut.title', { count })}
      description={t('counter.signOut.help')}
      confirmLabel={t('shell.signOut')}
      onConfirm={onConfirm}
    />
  );
}
