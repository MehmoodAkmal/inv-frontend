import { useTranslation } from 'react-i18next';
import { Button } from '../design-system';
import { updateLater, updateNow, useAppUpdate } from './updates';

/**
 * "A new version is ready". Part of the page layout (not floating), so it never
 * covers a button such as Take payment.
 */
export default function UpdateBanner() {
  const { t } = useTranslation();
  const { ready, busy } = useAppUpdate();
  if (!ready) return null;
  return (
    <div
      role="status"
      className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-primary/30 bg-primary/10 px-4 py-2"
    >
      <p className="min-w-0 flex-1 basis-48 text-body-sm text-fg">{t('appUpdate.message')}</p>
      <div className="flex gap-2">
        <Button size="md" loading={busy} onClick={updateNow}>
          {t('appUpdate.now')}
        </Button>
        <Button size="md" variant="ghost" onClick={updateLater}>
          {t('appUpdate.later')}
        </Button>
      </div>
    </div>
  );
}
