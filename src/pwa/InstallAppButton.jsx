import { useTranslation } from 'react-i18next';
import { Button } from '../design-system';
import { useInstallAction } from './useInstallAction';

/** "Install app" button with its steps dialog; nothing inside the installed app. */
export default function InstallAppButton({ className, variant = 'secondary', size = 'md' }) {
  const { t } = useTranslation();
  const { visible, install, dialog } = useInstallAction();
  return (
    <>
      {visible && (
        <Button variant={variant} size={size} className={className} onClick={install}>
          {t('installApp.button')}
        </Button>
      )}
      {dialog}
    </>
  );
}
