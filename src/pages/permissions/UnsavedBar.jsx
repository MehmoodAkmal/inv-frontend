import { useTranslation } from 'react-i18next';
import { Button, FormError } from '../../design-system';

/**
 * Sticky bar at the bottom of the page while there are unsaved changes:
 * how many, any save problem, and Discard / Save changes.
 */
export default function UnsavedBar({ count, saving, error, errorRef, onDiscard, onSave }) {
  const { t } = useTranslation();
  return (
    <div
      role="region"
      aria-label={t('permissions.barLabel')}
      className="sticky bottom-0 z-10 -mx-4 -mb-6 mt-4 border-t border-border bg-surface-raised px-4 py-3 lg:-mx-6 lg:px-6"
    >
      <FormError ref={errorRef} message={error} className="mb-2" />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p aria-live="polite" className="text-start text-body-sm font-medium text-fg">
          {count > 0 ? t('permissions.unsaved', { count }) : null}
        </p>
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1 sm:flex-none" disabled={saving} onClick={onDiscard}>
            {t('permissions.discard')}
          </Button>
          <Button className="flex-1 sm:flex-none" loading={saving} onClick={onSave}>
            {t('permissions.save')}
          </Button>
        </div>
      </div>
    </div>
  );
}
