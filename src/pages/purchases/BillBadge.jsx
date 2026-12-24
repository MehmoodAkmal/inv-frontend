import { useTranslation } from 'react-i18next';
import { Badge } from '../../design-system';
import { billStatus } from './purchaseRules';

/** "Undone" / "Partly undone"; nothing for a normal bill. */
export default function BillBadge({ bill }) {
  const { t } = useTranslation();
  const status = billStatus(bill);
  if (!status) return null;
  return <Badge variant={status === 'undone' ? 'danger' : 'warning'}>{t(`bills.status.${status}`)}</Badge>;
}
