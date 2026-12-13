import { useTranslation } from 'react-i18next';
import { Badge } from '../../design-system';
import { closeStatus } from './dayCloseUtils';

const personOf = (p) => (typeof p === 'object' && p ? (p.name ?? '') : '');

/**
 * Where a close stands with the owner: "Waiting for owner", "Approved by Ali"
 * or "Sent back". Old closes (from before approvals) get no status badge: the
 * plain "Closed" label, or nothing with plainWhenOld={false}.
 */
export default function CloseStatusBadge({ close, plainWhenOld = true }) {
  const { t } = useTranslation();
  const status = closeStatus(close);
  if (status === 'pending') {
    return (
      <Badge variant="warning" data-testid="close-status">
        {t('dayClose.status.pending')}
      </Badge>
    );
  }
  if (status === 'approved') {
    const name = personOf(close.decidedBy);
    return (
      <Badge variant="success" data-testid="close-status">
        {name ? t('dayClose.status.approvedBy', { name }) : t('dayClose.status.approved')}
      </Badge>
    );
  }
  if (status === 'rejected') {
    return (
      <Badge variant="danger" data-testid="close-status">
        {t('dayClose.status.sentBack')}
      </Badge>
    );
  }
  return plainWhenOld ? <Badge variant="success">{t('dayClose.record.closed')}</Badge> : null;
}
