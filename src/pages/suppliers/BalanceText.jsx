import { useTranslation } from 'react-i18next';
import { cn } from '../../design-system';
import { useMoney } from '../dayclose/useMoney';
import { balanceKind } from './supplierUtils';

/** "You owe Rs. 5,000" / "Paid ahead Rs. 1,000" / "Nothing owed". size: 'sm' | 'lg' */
export default function BalanceText({ balance, size = 'sm', className }) {
  const { t } = useTranslation();
  const money = useMoney();
  const kind = balanceKind(balance);
  const big = size === 'lg';
  if (kind === 'clear') {
    return <span className={cn('text-muted', big ? 'text-title-sm font-bold' : 'text-body-sm', className)}>{t('suppliers.balance.clear')}</span>;
  }
  return (
    <span className={cn('flex flex-col', big ? 'items-start' : 'items-end', className)}>
      <span className={cn('text-muted', big ? 'text-body-sm' : 'text-caption')}>
        {kind === 'owe' ? t('suppliers.balance.youOwe') : t('suppliers.balance.paidAhead')}
      </span>
      <span
        className={cn(
          'money font-bold',
          kind === 'owe' ? 'text-fg' : 'text-info',
          big ? 'text-display' : 'text-body'
        )}
      >
        {money(Math.abs(Number(balance) || 0))}
      </span>
    </span>
  );
}
