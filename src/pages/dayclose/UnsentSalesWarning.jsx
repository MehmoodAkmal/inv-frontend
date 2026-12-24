import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { useSaleSync } from '../counter/offline/saleSyncContext';
import { bySeller, needsAttention, othersInShop } from '../counter/unsentSales';
import { saleDay } from '../sales/review/reviewUtils';

/**
 * Sales of this branch still on this device, by anyone of the shop: their cash
 * is in the drawer but not in the expected number. An earlier day only counts
 * the sales of that day; today also counts older ones that never got through.
 */
export default function UnsentSalesWarning({ branchId, date, isToday }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { queue = [], others = [] } = useSaleSync();

  const here = (e) => String(e.branchId) === String(branchId) && (isToday || saleDay({ createdAt: e.soldAt }) === date);
  const mine = queue.filter(here);
  const attention = mine.filter(needsAttention).length;
  const waiting = mine.length - attention;
  const people = bySeller(othersInShop(others, user).filter(here));
  if (!mine.length && !people.length) return null;

  return (
    <div
      role="status"
      data-testid="unsent-warning"
      className="flex flex-col gap-1.5 rounded-md bg-warning/10 p-3 text-body-sm text-warning"
    >
      {waiting > 0 && <p>{t('dayClose.waitingSales', { count: waiting })}</p>}
      {attention > 0 && <p>{t('dayClose.attentionSales', { count: attention })}</p>}
      {people.map((p) => (
        <p key={p.userId}>
          {p.name
            ? t('dayClose.otherSales', { count: p.count, name: p.name })
            : t('dayClose.otherSalesNoName', { count: p.count })}
        </p>
      ))}
      <p className="font-semibold">{t('dayClose.cashMayNotMatch')}</p>
    </div>
  );
}
