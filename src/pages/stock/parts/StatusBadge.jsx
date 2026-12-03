import { useTranslation } from 'react-i18next';
import { Badge } from '../../../design-system';

const VARIANTS = {
  // transfers
  sent: 'warning',
  received: 'success',
  cancelled: 'neutral',
  // adjustments
  applied: 'success',
  pending: 'warning',
  rejected: 'danger',
  // counts
  draft: 'info',
  submitted: 'warning',
  approved: 'success',
};

/** Status in plain words. kind: 'transfer' | 'adjustment' | 'count' */
export default function StatusBadge({ kind, status }) {
  const { t } = useTranslation();
  return <Badge variant={VARIANTS[status] ?? 'neutral'}>{t(`stock.status.${kind}.${status}`)}</Badge>;
}
