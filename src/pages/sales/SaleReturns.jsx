import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Badge, Button } from '../../design-system';
import { useAuth } from '../../context/AuthContext';
import { can, hasFeature } from '../../utils/features';
import { useCurrency } from '../../utils/currency';
import { getSaleReturns } from '../../services/saleService';
import { howMuch, unitIn } from '../../utils/saleLine';
import { formatDateTime, unwrap } from '../stock/stockShared';
import { fullyReturned, returnStatusOf } from './returnUtils';

/** "Partly returned" / "Returned" label for a sale (nothing when not returned). */
export function ReturnBadge({ sale }) {
  const { t } = useTranslation();
  const status = returnStatusOf(sale);
  if (status === 'none') return null;
  return <Badge variant={status === 'full' ? 'danger' : 'warning'}>{t(`returns.badge.${status}`)}</Badge>;
}

/**
 * Inside a sale's detail: past returns and the "Return items" button
 * (for people allowed to take returns).
 */
export default function SaleReturns({ sale, onReturn }) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const { user, permissions } = useAuth();
  const returnsOn = hasFeature(user, 'returns');
  const canReturn = can(user, permissions, 'returns', 'create');
  const hasReturns = returnStatusOf(sale) !== 'none';
  const q = useQuery({
    queryKey: ['sale', sale._id, 'returns'],
    queryFn: () => getSaleReturns(sale._id).then(unwrap),
    enabled: hasReturns && returnsOn,
  });
  const list = q.data ?? [];
  const canStillReturn = canReturn && !fullyReturned(sale);

  if (!returnsOn || (!hasReturns && !canStillReturn)) return null;
  return (
    <section className="space-y-2 rounded-lg border border-border bg-surface-raised p-3 text-fg">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-body-sm font-semibold">
          {t('returns.sectionTitle')}
          <ReturnBadge sale={sale} />
        </h3>
        {canStillReturn && (
          <Button size="sm" variant="secondary" onClick={onReturn}>
            {t('returns.action')}
          </Button>
        )}
      </div>
      {hasReturns && (
        <>
          <p className="text-caption text-muted">
            {t('returns.totalBack', { amount: fmtCurr(sale.returnedAmount ?? 0) })}
          </p>
          {q.isLoading ? (
            <p className="text-caption text-muted">{t('app.loading')}</p>
          ) : (
            <ul className="divide-y divide-border">
              {list.map((r) => (
                <li key={r._id} className="py-2 text-body-sm">
                  <div className="flex items-start justify-between gap-2">
                    <span className="min-w-0">
                      {(r.items ?? []).map((i) => `${i.itemName} × ${howMuch({ ...i, unit: unitIn(sale, i) }, t)}`).join(', ')}
                      {r.restocked === false && (
                        <Badge variant="warning" className="ms-2 align-middle" data-testid="written-off-badge">
                          {t('returns.writtenOff')}
                        </Badge>
                      )}
                    </span>
                    <span className="money shrink-0 font-semibold">{fmtCurr(r.totalRefund)}</span>
                  </div>
                  <p className="text-caption text-muted">
                    {formatDateTime(r.createdAt, i18n.language)}
                    {r.createdBy ? ` · ${[r.createdBy.firstName, r.createdBy.lastName].filter(Boolean).join(' ')}` : ''}
                    {r.reason ? ` · ${r.reasonCode ? t(`returns.reasons.${r.reasonCode}`, { defaultValue: r.reason }) : r.reason}` : ''}
                  </p>
                  <p className="text-caption text-muted">
                    {r.creditApplied > 0 && t('returns.balanceLowered', { amount: fmtCurr(r.creditApplied) })}
                    {r.creditApplied > 0 && r.cashRefund > 0 && ' · '}
                    {r.cashRefund > 0 && t('returns.cashBack', { amount: fmtCurr(r.cashRefund) })}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
