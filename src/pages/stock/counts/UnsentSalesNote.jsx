import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../context/AuthContext';
import { useSaleSync } from '../../counter/offline/saleSyncContext';
import { bySeller, needsAttention, othersInShop } from '../../counter/unsentSales';

/**
 * Counter sales of the counted branch still on this device, by anyone of the
 * shop: the system does not know those goods are gone, so the count may show a
 * false difference. Only a warning; it never blocks the count.
 */
export default function UnsentSalesNote({ branchId, className = '' }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { queue = [], others = [] } = useSaleSync();

  const here = (e) => String(e.branchId) === String(branchId);
  const mine = queue.filter(here);
  const attention = mine.filter(needsAttention).length;
  const waiting = mine.length - attention;
  const people = bySeller(othersInShop(others, user).filter(here));
  if (!mine.length && !people.length) return null;

  return (
    <div
      role="status"
      data-testid="count-unsent"
      className={`flex flex-col gap-1.5 ds-name rounded-md bg-warning/10 p-3 text-body-sm text-warning ${className}`}
    >
      <p className="font-semibold">{t('counts.unsent.sendFirst')}</p>
      {waiting > 0 && <p>{t('counts.unsent.waiting', { count: waiting })}</p>}
      {attention > 0 && <p>{t('counts.unsent.attention', { count: attention })}</p>}
      {people.map((p) => (
        <p key={p.userId}>
          {p.name
            ? t('dayClose.otherSales', { count: p.count, name: p.name })
            : t('dayClose.otherSalesNoName', { count: p.count })}
        </p>
      ))}
    </div>
  );
}
