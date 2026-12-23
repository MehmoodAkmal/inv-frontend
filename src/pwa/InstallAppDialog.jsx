import { useTranslation } from 'react-i18next';
import { Button, Dialog, DialogContent, DialogFooter } from '../design-system';
import { useSaleSync } from '../pages/counter/offline/saleSyncContext';

// On these, the installed app keeps its own data, apart from the browser's.
const SEPARATE_STORAGE = ['ios', 'macSafari'];
const STEPS = { ios: 3, macSafari: 2, firefoxWindows: 2, chromiumManual: 2, inApp: 2, unsupported: 2 };

/** Steps for adding the app by hand. `kind` is one of useInstallApp's values. */
export default function InstallAppDialog({ open, onOpenChange, kind }) {
  const { t } = useTranslation();
  const { queue, others, waitingCount, sendNow, syncing } = useSaleSync();
  const separate = SEPARATE_STORAGE.includes(kind);
  // Sales still on this device would stay behind in the browser
  const waiting = separate ? queue.length + others.length : 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && STEPS[kind] && (
        <DialogContent title={t('installApp.title')} description={t('installApp.why')}>
          {waiting > 0 ? (
            <div role="alert" className="rounded-md border border-warning/30 bg-warning/10 px-3 py-2.5 text-body-sm text-fg">
              <p className="font-semibold">{t('installApp.waiting', { count: waiting })}</p>
              <p className="mt-1">{t('installApp.waitingHelp')}</p>
              {waitingCount > 0 && (
                <Button className="mt-3" loading={syncing} onClick={() => sendNow()}>
                  {t('installApp.sendNow')}
                </Button>
              )}
            </div>
          ) : (
            <>
              <ol className="list-decimal space-y-2 ps-5 text-body-sm text-fg">
                {Array.from({ length: STEPS[kind] }, (_, i) => (
                  <li key={i}>{t(`installApp.${kind}.step${i + 1}`)}</li>
                ))}
              </ol>
              {separate && <p className="mt-3 text-body-sm text-muted">{t('installApp.signInAgain')}</p>}
            </>
          )}
          <DialogFooter>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              {t('common.close')}
            </Button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}
