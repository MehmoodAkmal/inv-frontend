import { useTranslation } from 'react-i18next';
import { Card, CardHeader, Skeleton, cn } from '../../design-system';
import { useMoney } from './useMoney';
import { includesMoneyOut, moneyOutLines, movesOf, notInDrawerOf } from './dayCloseUtils';

function Line({ sign, label, detail, value }) {
  const money = useMoney();
  return (
    <div className="flex items-start justify-between gap-3 py-2">
      <dt className="min-w-0">
        <span className="block text-body-sm font-medium text-fg">{label}</span>
        {detail && <span className="block text-caption text-muted">{detail}</span>}
      </dt>
      <dd dir="ltr" className={cn('money shrink-0 text-body-sm font-semibold', sign === '−' && Number(value) > 0 ? 'text-danger' : 'text-fg')}>
        <span aria-hidden="true">{sign}</span>
        {money(value)}
      </dd>
    </div>
  );
}

/**
 * What the drawer should hold, and where that number comes from, in plain
 * words. data: GET /day-close/expected (or a saved close: same fields).
 * A saved close with openingCash (newer servers) adds it as the first line,
 * since its expectedCash includes the cash at the start of the day.
 */
export default function ExpectedCard({ data, loading, title, description }) {
  const { t } = useTranslation();
  const money = useMoney();
  const b = data?.breakdown ?? {};
  const d = data?.detail ?? {};
  const moneyOut = includesMoneyOut(data);
  const negative = Number(data?.expectedCash) < 0;
  // Money that went to JazzCash, bank…: shown, never part of the drawer figure
  const other = notInDrawerOf(data);
  // Owner money moves through the drawer (deposit to the bank, capital put in…)
  const moves = movesOf(data);

  return (
    <Card>
      <CardHeader title={title ?? t('dayClose.expected.title')} description={description} />
      <div className="p-4">
        {loading ? (
          <>
            <Skeleton className="h-10 w-40" />
            <Skeleton className="mt-4 h-24 w-full" />
          </>
        ) : (
          <>
            <p
              className={cn('money text-display font-bold', negative ? 'text-danger' : 'text-fg')}
              data-testid="expected-cash"
            >
              <span dir="ltr">{money(data?.expectedCash)}</span>
            </p>
            {negative && (
              <p className="mt-2 rounded-md bg-danger/10 p-3 text-body-sm text-danger" data-testid="expected-negative">
                {t('dayClose.expected.negative')}
              </p>
            )}
            <dl className="mt-3 divide-y divide-border border-y border-border">
              {data?.openingCash != null && (
                <Line sign="+" label={t('dayClose.opening.label')} value={data.openingCash} />
              )}
              <Line
                sign="+"
                label={t('dayClose.expected.cashSales')}
                detail={
                  d.creditSalesUpfront > 0
                    ? t('dayClose.expected.cashSalesWithUpfront', { count: d.cashSaleCount ?? 0, upfront: money(d.creditSalesUpfront) })
                    : t('dayClose.expected.cashSalesDetail', { count: d.cashSaleCount ?? 0 })
                }
                value={b.cashSales}
              />
              <Line
                sign="−"
                label={t('dayClose.expected.cashRefunds')}
                detail={t('dayClose.expected.cashRefundsDetail', { count: d.refundCount ?? 0 })}
                value={b.cashRefunds}
              />
              <Line
                sign="+"
                label={t('dayClose.expected.customerPayments')}
                detail={t('dayClose.expected.customerPaymentsDetail', { count: d.customerPaymentCount ?? 0 })}
                value={b.customerPaymentsCash}
              />
              {moneyOut &&
                moneyOutLines(data).map((m) => (
                  <Line
                    key={m.key}
                    sign="−"
                    label={t(`dayClose.expected.${m.label}`)}
                    detail={t(`dayClose.expected.${m.detail}`, { count: d[m.count] ?? 0 })}
                    value={b[m.key] ?? 0}
                  />
                ))}
              {moves.movesIn > 0 && (
                <Line
                  sign="+"
                  label={t('dayClose.expected.movesIn')}
                  detail={t('dayClose.expected.movesInDetail')}
                  value={moves.movesIn}
                />
              )}
              {moves.movesOut > 0 && (
                <Line
                  sign="−"
                  label={t('dayClose.expected.movesOut')}
                  detail={t('dayClose.expected.movesOutDetail')}
                  value={moves.movesOut}
                />
              )}
            </dl>
            {other && (
              <div className="mt-3 rounded-md bg-fg/5 p-3" data-testid="not-in-drawer">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-body-sm font-medium text-fg">{t('dayClose.expected.notInDrawer')}</p>
                    {other.count > 0 && (
                      <p className="text-caption text-muted">{t('dayClose.expected.notInDrawerDetail', { count: other.count })}</p>
                    )}
                  </div>
                  <p dir="ltr" className="money shrink-0 text-body-sm font-semibold text-fg" data-testid="not-in-drawer-total">
                    {other.net < 0 ? '−' : ''}
                    {money(Math.abs(other.net))}
                  </p>
                </div>
                <ul className="mt-2 flex flex-col gap-0.5">
                  {other.parts.map((p) => (
                    <li key={p.key} className="flex items-center justify-between gap-3 text-caption text-muted">
                      <span>{t(`dayClose.expected.notInDrawerParts.${p.key}`)}</span>
                      <span dir="ltr" className="money">
                        {p.sign} {money(p.value)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {!moneyOut && (
              <p className="mt-3 rounded-md bg-info/10 p-3 text-body-sm text-info" data-testid="expenses-note">
                {t('dayClose.expected.expensesNote')}
              </p>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
