import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Card, Skeleton, cn, focusRing } from '../../design-system';
import { useCurrency } from '../../utils/currency';
import { isolate } from '../dayclose/closeShare';
import PartFailed from './PartFailed';

const PARTS = [
  { key: 'toReceive', to: '/reports/customer-dues' },
  { key: 'toPay', to: '/reports/supplier-dues' },
  { key: 'stockValue', to: '/reports/stock' },
];
const COLUMNS = { 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3' };

/**
 * Money to receive, money to pay and what the stock cost, as of now. Each opens
 * its report. balances: the answer of getHomeBalances; a part that is not in it
 * is not for this person, and with no part there is no card.
 * topCustomer: who owes most in the whole business (only for all branches).
 * payIsForAll: one branch is shown, but suppliers belong to the whole business.
 * onRetry: given when the amounts could not be loaded.
 */
export default function BalancesCard({ balances, loading, topCustomer, payIsForAll, onRetry }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const parts = PARTS.filter(({ key }) => typeof balances?.[key]?.amount === 'number');
  if (!loading && !onRetry && !parts.length) return null;
  const notes = {
    toReceive:
      topCustomer && balances?.toReceive?.amount > 0
        ? t('home.attention.owedDetail', { name: topCustomer.name, amount: isolate(fmtCurr(topCustomer.currentBalance, 0).replace(/ /g, '\u00a0')) }) // never cut in two
        : null,
    toPay: payIsForAll ? t('home.balances.allBranches') : null,
  };

  return (
    <Card>
      <h2 className="border-b border-border px-4 py-3 text-body font-semibold text-fg">{t('home.balances.title')}</h2>
      {onRetry ? (
        <PartFailed onRetry={onRetry} />
      ) : loading ? (
        <div className="space-y-3 p-4">
          <Skeleton className="h-11 w-full" />
        </div>
      ) : (
        <ul className={cn('grid grid-cols-1 divide-y divide-border sm:divide-x sm:divide-y-0 rtl:sm:divide-x-reverse', COLUMNS[parts.length])}>
          {parts.map(({ key, to }) => (
            <li key={key} className="min-w-0">
              <Link
                to={to}
                className={cn(
                  'flex h-full min-h-touch items-center justify-between gap-3 px-4 py-3 hover:bg-fg/5 sm:flex-col sm:items-start sm:justify-start sm:gap-1',
                  focusRing
                )}
              >
                <span className="min-w-0">
                  <span className="ds-name block text-body-sm text-muted">{t(`home.balances.${key}`)}</span>
                  {notes[key] && <span className="ds-name block text-caption text-muted sm:hidden">{notes[key]}</span>}
                </span>
                <bdi dir="ltr" className="money shrink-0 text-body font-bold text-fg sm:text-title-sm">
                  {fmtCurr(balances[key].amount, 0)}
                </bdi>
                {notes[key] && <span className="ds-name hidden text-caption text-muted sm:block">{notes[key]}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
