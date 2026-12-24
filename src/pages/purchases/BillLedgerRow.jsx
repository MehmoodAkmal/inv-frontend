import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Badge, cn, focusRing } from '../../design-system';
import { useMoney } from '../dayclose/useMoney';
import { isolate } from '../dayclose/closeShare';
import { formatDate, formatDateTime, idOf, nameOf } from '../stock/stockShared';
import { billTitle, isolateAuto } from './purchaseRules';
import { useBillAccess } from './useBillAccess';

/** A whole bill, or what was taken back from it, as one row of the supplier's account (rows of kind 'bill' and 'bill_undo'). */
export default function BillLedgerRow({ row, branches }) {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  const { canOpenIn } = useBillAccess();
  const undo = row.kind === 'bill_undo';
  const title = billTitle(row.billNumber, t);
  const id = idOf(row.purchaseId);
  const facts = [
    nameOf(row.branchId, branches),
    row.lineCount > 0 && t('bills.products', { count: row.lineCount }),
    row.billDate && t('bills.statement.date', { date: formatDate(row.billDate, i18n.language) }),
    Number(row.paid) > 0 && `${t('bills.paidWhenReceived')} ${isolate(money(row.paid))}`,
  ].filter(Boolean);
  return (
    <li className="flex items-start gap-3 px-4 py-3" data-testid={undo ? 'ledger-bill-undo' : 'ledger-bill'}>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <Badge variant={undo ? 'danger' : 'warning'}>{t(`bills.statement.${undo ? 'undo' : 'bill'}`)}</Badge>
          <span className="text-caption text-muted">{formatDateTime(row.createdAt, i18n.language)}</span>
        </span>
        {canOpenIn(idOf(row.branchId)) ? (
          <Link
            to={`/stock/bills/${id}`}
            className={cn('inline-flex min-h-touch items-center rounded text-body-sm font-semibold text-primary hover:underline', focusRing)}
          >
            {title}
          </Link>
        ) : (
          <span className="mt-1 block text-body-sm font-semibold text-fg">{title}</span>
        )}
        {facts.length > 0 && <span className="block text-caption text-muted">{facts.map(isolateAuto).join(' · ')}</span>}
      </span>
      <span className="shrink-0 text-end">
        <span className={cn('money block text-body-sm font-semibold', undo ? 'text-success' : 'text-fg')}>
          <bdi dir="ltr">
            {undo ? '−' : '+'}
            {money(row.amount)}
          </bdi>
        </span>
        <span className="money block text-caption text-muted">
          {t('suppliers.ledger.balanceAfter', { amount: money(row.balanceAfter) })}
        </span>
      </span>
    </li>
  );
}
