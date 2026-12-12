import { useTranslation } from 'react-i18next';
import { Badge } from '../../../design-system';
import { PLANS } from '../clients/clientUtils';

const VARIANT = { free: 'neutral', basic: 'info', pro: 'primary' };

/** The client's plan (Free / Basic / Pro). */
export default function PlanBadge({ plan }) {
  const { t } = useTranslation();
  const p = String(plan || 'free').toLowerCase();
  const known = PLANS.includes(p) ? p : 'free';
  return <Badge variant={VARIANT[known]}>{t(`clients.plans.${known}`)}</Badge>;
}
