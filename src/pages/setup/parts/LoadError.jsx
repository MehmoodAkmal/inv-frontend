import { useTranslation } from 'react-i18next';
import { FormError } from '../../../design-system';

/** A list or form that couldn't load: the reason inline, with "Try again". */
export default function LoadError({ onRetry, className }) {
  const { t } = useTranslation();
  return <FormError message={t('setup.loadError')} onRetry={onRetry} className={className} />;
}
