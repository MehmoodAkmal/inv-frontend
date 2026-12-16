import { useTranslation } from 'react-i18next';
import { Badge } from '../../../design-system';
import { SUBSCRIPTION_BADGE, formatDay } from './clientUtils';

/**
 * The client's end date with its status from the server's `subscription`
 * summary: Active, Due soon, In grace days, Ended, No date set or Unlimited.
 * A dash when the summary is missing (older server).
 */
export default function SubscriptionBadge({ subscription }) {
  const { t, i18n } = useTranslation();
  const status = subscription?.status;
  if (!SUBSCRIPTION_BADGE[status]) {
    return <span className="text-body-sm text-muted">—</span>;
  }
  const day = status === 'unlimited' ? null : subscription.paidUntil;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {day && <span className="whitespace-nowrap text-body-sm text-fg">{formatDay(day, i18n.language)}</span>}
      <Badge variant={SUBSCRIPTION_BADGE[status]} data-testid="subscription-badge">
        {t(`clients.subscription.${status}`)}
      </Badge>
    </span>
  );
}
