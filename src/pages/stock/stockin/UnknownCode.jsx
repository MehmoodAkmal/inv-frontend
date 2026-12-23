import { useTranslation } from 'react-i18next';
import { Button } from '../../../design-system';

/**
 * A scanned code that is not one of the shop's active products.
 * result: { kind: 'notFound' | 'archived' | 'failed', code, item? }
 */
export default function UnknownCode({ result, canCreate, canEdit, busy, error, onAdd, onTurnOn, onClose }) {
  const { t } = useTranslation();
  const { kind, code, item } = result;
  const title = {
    notFound: t('scan.notFound'),
    failed: t('scan.failed'),
    archived: t('scan.archived', { name: item?.name }),
  }[kind];

  return (
    <div role="alert" data-testid="scan-unknown" className="flex flex-col gap-2 rounded-md border border-warning bg-warning/10 p-3">
      <p className="text-body-sm font-medium text-fg">
        {title}
        <bdi dir="ltr" className="ms-2 break-all font-semibold">
          {code}
        </bdi>
      </p>
      {kind === 'notFound' && !canCreate && <p className="text-body-sm text-muted">{t('scan.askOwnerAdd')}</p>}
      {kind === 'archived' && !canEdit && <p className="text-body-sm text-muted">{t('scan.askOwnerOn')}</p>}
      {error && <p className="text-caption font-medium text-danger">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {kind === 'notFound' && canCreate && (
          <Button className="min-h-touch" onClick={onAdd}>
            {t('scan.addNew')}
          </Button>
        )}
        {kind === 'archived' && canEdit && (
          <Button className="min-h-touch" loading={busy} onClick={onTurnOn}>
            {t('scan.turnOn')}
          </Button>
        )}
        <Button variant="secondary" className="min-h-touch" onClick={onClose} disabled={busy}>
          {t('common.close')}
        </Button>
      </div>
    </div>
  );
}
