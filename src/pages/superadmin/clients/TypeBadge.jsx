import { useTranslation } from 'react-i18next';
import { Badge } from '../../../design-system';
import { TYPE_BADGE } from './clientUtils';

/** Trial / Paid / Unlimited. `type` is the effective type the server sends. */
export default function TypeBadge({ type }) {
  const { t } = useTranslation();
  if (!TYPE_BADGE[type]) return <span className="text-body-sm text-muted">—</span>;
  return (
    <Badge variant={TYPE_BADGE[type]} data-testid="type-badge">
      {t(`clients.type.${type}`)}
    </Badge>
  );
}
