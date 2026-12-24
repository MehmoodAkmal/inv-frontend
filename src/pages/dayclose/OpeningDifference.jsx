import { useTranslation } from 'react-i18next';
import { cn } from '../../design-system';
import { formatDay, openingDifferenceOf } from './dayCloseUtils';
import { useMoney } from './useMoney';

/**
 * What the last close left in the drawer against the cash this day started
 * with. The day's own difference stays 0 when a lower start amount is typed,
 * so it is always said here. Nothing for records without a suggested amount.
 */
export default function OpeningDifference({ close, className }) {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  const diff = openingDifferenceOf(close);
  if (!diff) return null;
  const same = diff.kind === 'exact';
  const left = close.openingFrom
    ? t('dayClose.openingDiff.leftOn', { date: formatDay(close.openingFrom, i18n.language) })
    : t('dayClose.openingDiff.left');
  return (
    <div
      className={cn('text-caption', same ? 'text-muted' : 'rounded-md bg-warning/10 px-2 py-1.5 text-fg', className)}
      data-testid="opening-difference"
      data-kind={diff.kind}
    >
      <p>
        {left}: <bdi className="money">{money(close.openingSuggested)}</bdi>
      </p>
      <p className={same ? undefined : 'text-body-sm font-semibold text-warning'}>
        {same
          ? t('dayClose.openingDiff.same')
          : t(`dayClose.openingDiff.${diff.kind === 'short' ? 'less' : 'more'}`, { amount: money(diff.amount) })}
      </p>
    </div>
  );
}
