import { useTranslation } from 'react-i18next';
import { Button } from '../design-system';

/**
 * Shown inside a form when the server says the customer or supplier is already
 * in the list (see duplicateInfo). It explains in plain words and offers the
 * way forward: "Turn it back on" when the old one is switched off, or
 * "Save anyway" when it may be a different person (same name, no phone match).
 * kind: 'customer' | 'supplier'.
 */
export default function DuplicateNotice({ kind, info, onSaveAnyway, onReactivate, allowReactivate = true, busy = false, className = '' }) {
  const { t } = useTranslation();
  if (!info) return null;
  const name = info.existingName ?? '';
  const reactivate = info.existingInactive && allowReactivate && onReactivate;
  const key = info.existingInactive
    ? 'inactive'
    : info.reason === 'same_name'
      ? 'sameName'
      : 'exact';
  return (
    <div
      role="alert"
      tabIndex={-1}
      className={`flex flex-col gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2.5 text-body-sm text-fg ${className}`}
      data-testid="duplicate-notice"
    >
      <p className="font-medium">{t(`duplicates.${kind}.${key}`, { name, defaultValue: info.text ?? undefined })}</p>
      {(reactivate || (info.canOverride && onSaveAnyway)) && (
        <div className="flex flex-wrap gap-2">
          {reactivate && (
            <Button size="sm" onClick={onReactivate} loading={busy}>
              {t('duplicates.reactivate')}
            </Button>
          )}
          {info.canOverride && onSaveAnyway && (
            <Button size="sm" variant={reactivate ? 'secondary' : 'primary'} onClick={onSaveAnyway} disabled={busy}>
              {t('duplicates.saveAnyway')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
