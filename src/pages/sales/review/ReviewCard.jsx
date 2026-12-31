import { useTranslation } from 'react-i18next';
import { Badge, Button, Card } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import { qtyText, soldByAmount, soldInPacks, soldText } from '../../../utils/saleLine';
import { formatDateTime } from '../../stock/stockShared';
import { formatDay } from '../../dayclose/dayCloseUtils';
import { OtherBranchNote } from '../../customers/ShortPhone';
import { countedLines, lowPriceLines, personName, priceLines, reasonLines, resolutionKey, reviewChoices, saleDay, shortLines, shownQty, soldAfterDayClose, soldTime } from './reviewUtils';

/** What was charged against the price now; the price of the product is always for one unit, not for a pack. */
function priceText(l, { t, fmtCurr }) {
  if (soldInPacks(l)) return t('salesReview.packLine', { packs: soldText(l, t), charged: fmtCurr(l.packPrice), price: fmtCurr(l.listPrice) });
  if (soldByAmount(l)) return t('salesReview.amountLine', { amount: fmtCurr(l.amount), qty: shownQty(l, t), price: fmtCurr(l.listPrice) });
  return t('salesReview.priceLine', { charged: fmtCurr(l.sellingPrice), price: fmtCurr(l.listPrice) });
}

/**
 * One flagged sale: where, when, who, what was wrong (short stock, a price
 * change, sold after the day was closed, sold before a stock count) and the
 * decision. "Stock corrected" only shows when something was short, "Put stock
 * back" when a count had already left the goods out. blockedBy ('ownerOnly' | 'ownSale'): this
 * person may not decide, so the reason shows instead of the buttons.
 */
export default function ReviewCard({ sale, onDecide, blockedBy = null }) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const pending = sale.reviewStatus === 'pending';
  const seller = personName(sale.createdBy);
  const shorts = shortLines(sale);
  const prices = priceLines(sale);
  const lowPrices = lowPriceLines(sale);
  const reasons = reasonLines(sale);
  const counted = countedLines(sale);
  const afterClose = soldAfterDayClose(sale);
  const day = saleDay(sale);

  return (
    <Card as="li" className="flex flex-col gap-3 p-4" data-testid="review-card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-body font-semibold text-fg">{sale.branchId?.name ?? ''}</p>
          <p className="text-caption text-muted">
            {t('salesReview.soldAt', { time: formatDateTime(soldTime(sale), i18n.language) })}
            {seller ? ` · ${t('salesReview.by', { name: seller })}` : ''}
            {sale.syncedAt ? ` · ${t('salesReview.sentAt', { time: formatDateTime(sale.syncedAt, i18n.language) })}` : ''}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="money text-body font-bold text-fg">{fmtCurr(sale.totalAmount)}</span>
          <Badge variant={pending ? 'warning' : 'success'}>{t(resolutionKey(sale.reviewStatus))}</Badge>
        </div>
      </div>

      <ul className="flex flex-col gap-1 rounded-md bg-warning/10 p-3">
        {afterClose && (
          <li className="text-body-sm font-semibold text-fg" data-testid="review-day-closed">
            {day
              ? t('salesReview.dayClosedLine', { day: formatDay(day, i18n.language, { weekday: 'short', day: 'numeric', month: 'short' }) })
              : t('salesReview.dayClosedLineNoDay')}
          </li>
        )}
        {reasons.map((r) => (
          <li key={r} className="ds-name text-body-sm font-semibold text-fg" data-testid={`review-${r}`}>
            {t(`salesReview.reasons.${r}`)}
          </li>
        ))}
        {counted.map((l, i) => (
          <li key={`counted-${l.itemId ?? l.itemName}-${i}`} className="ds-name text-body-sm text-fg" data-testid="review-counted">
            <bdi className="font-semibold">{l.itemName}</bdi>
            {': '}
            {l.countedAt
              ? t('salesReview.countedLine', { qty: shownQty(l, t), time: formatDateTime(l.countedAt, i18n.language) })
              : t('salesReview.countedLineNoTime', { qty: shownQty(l, t) })}
          </li>
        ))}
        {shorts.map((l, i) => (
          <li key={`${l.itemName}-${i}`} className="text-body-sm text-fg">
            <span className="font-semibold">{l.itemName}</span>
            {': '}
            {t('salesReview.shortLine', { sold: qtyText(l.quantity, l.unit, t), had: qtyText(l.had, l.unit, t), short: qtyText(l.shortQuantity, l.unit, t) })}
          </li>
        ))}
        {prices.map((l, i) => (
          <li key={`price-${l.itemName}-${i}`} className="text-body-sm text-fg">
            <span className="font-semibold">{l.itemName}</span>
            {': '}
            {priceText(l, { t, fmtCurr })}
          </li>
        ))}
        {lowPrices.map((l, i) => (
          <li key={`low-${l.itemName}-${i}`} className="text-body-sm text-fg">
            <span className="font-semibold">{l.itemName}</span>
            {': '}
            {t('salesReview.lowLine', { charged: fmtCurr(l.sellingPrice), price: fmtCurr(l.lowestPrice) })}
          </li>
        ))}
      </ul>

      {sale.customerId?.name && (
        <div>
          <p className="text-caption text-muted">{t('salesReview.customer', { name: sale.customerId.name })}</p>
          <OtherBranchNote customer={sale.customerId} />
        </div>
      )}

      {pending && blockedBy ? (
        <p className="rounded-md bg-fg/5 p-3 text-body-sm text-muted" data-testid="review-blocked">
          {t(`salesReview.blocked.${blockedBy}`)}
        </p>
      ) : pending ? (
        <div className="flex flex-wrap gap-2">
          {reviewChoices(sale).map((choice, i) => (
            <Button key={choice} variant={i === 0 ? 'primary' : 'secondary'} onClick={() => onDecide(sale, choice)}>
              {t(`salesReview.actions.${choice}`)}
            </Button>
          ))}
        </div>
      ) : (
        <p className="text-caption text-muted">
          {t('salesReview.decided', {
            name: personName(sale.reviewedBy) || '—',
            time: formatDateTime(sale.reviewedAt, i18n.language),
          })}
          {sale.reviewNote ? ` · “${sale.reviewNote}”` : ''}
        </p>
      )}
    </Card>
  );
}
