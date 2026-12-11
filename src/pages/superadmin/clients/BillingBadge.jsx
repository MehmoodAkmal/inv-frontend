import { useTranslation } from 'react-i18next';
import { Badge } from '../../../design-system';
import { BILLING_BADGE, billingStatus, formatDay } from './clientUtils';

/** "Paid until" date with an Overdue / Due soon / Paid badge, or "—" when not set. */
export default function BillingBadge({ paidUntil, now }) {
  const { t, i18n } = useTranslation();
  const status = billingStatus(paidUntil, now);
  if (status === 'none') {
    return (
      <span className="text-body-sm text-muted" aria-label={t('clients.billing.none')}>
        —
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="whitespace-nowrap text-body-sm text-fg">{formatDay(paidUntil, i18n.language)}</span>
      <Badge variant={BILLING_BADGE[status]} data-testid="billing-badge">
        {t(`clients.billing.${status}`)}
      </Badge>
    </span>
  );
}
