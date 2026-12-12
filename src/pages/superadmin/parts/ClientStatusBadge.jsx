import { useTranslation } from 'react-i18next';
import { Badge } from '../../../design-system';

/** Active / Suspended label for a client. */
export default function ClientStatusBadge({ isActive }) {
  const { t } = useTranslation();
  return (
    <Badge variant={isActive ? 'success' : 'danger'}>
      {isActive ? t('platform.status.active') : t('platform.status.suspended')}
    </Badge>
  );
}
