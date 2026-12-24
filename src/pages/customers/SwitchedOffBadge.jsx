import { useTranslation } from 'react-i18next';
import { Badge } from '../../design-system';

/** "Switched off" next to a customer's name; nothing for an active one. */
export default function SwitchedOffBadge({ customer, className }) {
  const { t } = useTranslation();
  if (customer?.isActive !== false) return null;
  return (
    <Badge variant="neutral" className={className}>
      {t('customers.switchedOff')}
    </Badge>
  );
}
