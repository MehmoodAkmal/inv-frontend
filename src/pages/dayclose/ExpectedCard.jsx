import { useTranslation } from 'react-i18next';
import { Card, CardHeader, Skeleton, cn } from '../../design-system';
import { useMoney } from './useMoney';

function Line({ sign, label, detail, value }) {
  const money = useMoney();
  return (
    <div className="flex items-start justify-between gap-3 py-2">
      <dt className="min-w-0">
        <span className="block text-body-sm font-medium text-fg">{label}</span>
        {detail && <span className="block text-caption text-muted">{detail}</span>}
      </dt>
      <dd dir="ltr" className={cn('money shrink-0 text-body-sm font-semibold', sign === '−' && Number(value) > 0 ? 'text-danger' : 'text-fg')}>
        <span aria-hidden="true">{sign} </span>
        {money(value)}
      </dd>
    </div>
  );
}

/**
 * What the drawer should hold, and where that number comes from, in plain
 * words. data: GET /day-close/expected (or a saved close: same fields).
 */
export default function ExpectedCard({ data, loading, title, description }) {
  const { t } = useTranslation();
  const money = useMoney();
  const b = data?.breakdown ?? {};
  const d = data?.detail ?? {};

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
            <p className="money text-display font-bold text-fg" data-testid="expected-cash">
              {money(data?.expectedCash)}
            </p>
            <dl className="mt-3 divide-y divide-border border-y border-border">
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
            </dl>
            <p className="mt-3 rounded-md bg-info/10 p-3 text-body-sm text-info" data-testid="expenses-note">
              {t('dayClose.expected.expensesNote')}
            </p>
          </>
        )}
      </div>
    </Card>
  );
}
