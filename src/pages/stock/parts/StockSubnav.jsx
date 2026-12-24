import { NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../../../design-system';
import { useBranchCount } from '../../../navigation/branchSelection';
import { useStockAccess } from '../stockShared';

/** Links between the stock screens (handy on phones, where the menu is hidden). */
export default function StockSubnav() {
  const { t } = useTranslation();
  const { can } = useStockAccess();
  const { isMultiBranch } = useBranchCount();
  const links = [
    { to: '/stock', label: t('nav.items.stockLevels'), show: true, end: true },
    { to: '/stock/transfers', label: t('nav.items.transfers'), show: can('transfers', 'view') && isMultiBranch },
    { to: '/stock/adjustments', label: t('nav.items.adjustments'), show: can('adjustments', 'view') },
    { to: '/stock/counts', label: t('nav.items.stockCounts'), show: can('stockCounts', 'view') },
    { to: '/stock/in', label: t('nav.items.stockIn'), show: can('stock', 'addPurchase') },
    { to: '/stock/bills', label: t('nav.items.purchaseBills'), show: can('stock', 'addPurchase') },
    { to: '/suppliers', label: t('nav.items.suppliers'), show: can('suppliers', 'view') },
  ].filter((l) => l.show);
  if (links.length < 2) return null;
  return (
    <nav aria-label={t('stock.subnav')} className="-mx-1 mb-4 flex gap-1 overflow-x-auto pb-1">
      {links.map((l) => (
        <NavLink
          key={l.to}
          to={l.to}
          end={l.end}
          className={({ isActive }) =>
            cn(
              'inline-flex min-h-touch shrink-0 items-center rounded-full px-4 text-body-sm font-medium',
              isActive ? 'bg-primary text-primary-foreground' : 'bg-fg/5 text-fg hover:bg-fg/10',
              focusRing
            )
          }
        >
          {l.label}
        </NavLink>
      ))}
    </nav>
  );
}
