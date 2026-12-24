import { useTranslation } from 'react-i18next';
import { sanitizeMoney } from '../../../design-system/money';
import { useCurrency } from '../../../utils/currency';
import { creditSplit, round2 } from '../cartMath';
import CustomerPicker from './CustomerPicker';
import { MoneyAccountChips } from '../../accounts/MoneyAccountPicker';

/**
 * On credit: the customer, what they pay now (optional) and what goes on their account.
 * When something is paid now and there are money accounts, chips say where it went.
 */
export default function CreditPayment({ total, payment, onPayment, customers, canAddCustomer, online, branchId, onCustomerAdded, accounts = [] }) {
  const { t } = useTranslation();
  const { symbol, fmtCurr } = useCurrency();
  const split = creditSplit(total, payment.paidNow);
  const customer = customers.find((c) => c.id === payment.customerId);

  return (
    <div className="flex flex-col gap-3">
      <CustomerPicker
        customers={customers}
        value={payment.customerId}
        onChange={(id) => onPayment({ customerId: id })}
        canAdd={canAddCustomer}
        online={online}
        branchId={branchId}
        onAdded={onCustomerAdded}
      />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="counter-paid-now" className="text-body-sm font-medium text-fg">
          {t('counter.pay.paidNow')}
        </label>
        <div className="relative" dir="ltr">
          <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-body-sm font-medium text-muted" aria-hidden="true">
            {symbol}
          </span>
          <input
            id="counter-paid-now"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            aria-invalid={split.tooMuch || undefined}
            className="money h-12 w-full rounded-md border border-border bg-surface-raised pe-3 text-end text-body text-fg focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/40 aria-[invalid=true]:border-danger"
            style={{ paddingLeft: `calc(${symbol.length}ch + 1.5rem)` }}
            value={payment.paidNow}
            onChange={(e) => onPayment({ paidNow: sanitizeMoney(e.target.value) })}
          />
        </div>
        {split.tooMuch && (
          <p className="text-caption font-medium text-danger" role="alert">
            {t('counter.errors.paidTooMuch')}
          </p>
        )}
      </div>
      {split.paid > 0 && (
        <MoneyAccountChips
          accounts={accounts}
          label={t('moneyAccounts.picker.receivedIn')}
          value={payment.moneyAccountId ?? ''}
          onChange={(id) => onPayment({ moneyAccountId: id || null })}
          testId="counter-money-accounts"
          variant="pills"
        />
      )}
      <div className="flex flex-col gap-0.5 rounded-md bg-info/10 px-3 py-2 text-info" aria-live="polite">
        <div className="flex items-center justify-between">
          <span className="text-body-sm font-semibold">{t('counter.pay.onAccount')}</span>
          <span className="money text-title-sm font-bold" data-testid="on-account">
            {fmtCurr(split.owed)}
          </span>
        </div>
        {customer && !customer.balanceHidden && (
          <p className="text-caption">
            {t('counter.pay.newBalance', { amount: fmtCurr(round2((customer.balance ?? 0) + split.owed)) })}
          </p>
        )}
      </div>
    </div>
  );
}
