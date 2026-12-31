import { useTranslation } from 'react-i18next';
import { Button } from '../../design-system';

/** In place of one part of Home that did not load: never a zero, never "all clear". */
export default function PartFailed({ onRetry, className = 'text-muted' }) {
  const { t } = useTranslation();
  return (
    <div role="status" className="flex flex-col items-center gap-3 px-4 py-6 text-center">
      <p className={`text-body-sm ${className}`}>{t('home.loadFailed')}</p>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        {t('validation.retry')}
      </Button>
    </div>
  );
}
