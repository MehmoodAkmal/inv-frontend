import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../../../design-system';
import { sanitizeMoney } from '../../../design-system/money';
import { useCurrency } from '../../../utils/currency';
import { cashChange, quickAmounts } from '../cartMath';
import { MoneyAccountChips } from '../../accounts/MoneyAccountPicker';

/**
 * Cash: amount given (quick buttons for the usual notes) and the change to give back.
 * With money accounts (JazzCash, bank…) chips say where the money goes; a
 * non-drawer account is paid exactly, so there is no amount given or change.
 */
export default function CashPayment({ total, given, onGiven, accounts = [], moneyAccountId = null, onAccount }) {
  const { t } = useTranslation();
  const { symbol, fmtCurr } = useCurrency();
  const cash = cashChange(total, given);
  const quick = quickAmounts(total);
  const chips = (
    <MoneyAccountChips
      accounts={accounts}
      label={t('moneyAccounts.picker.receivedIn')}
      value={moneyAccountId ?? ''}
      onChange={(id) => onAccount?.(id || null)}
      testId="counter-money-accounts"
      variant="pills"
    />
  );

  if (moneyAccountId) return <div className="flex flex-col gap-2">{chips}</div>;

  return (
    <div className="flex flex-col gap-2">
      {chips}
      <div className="flex items-center gap-2">
        <label htmlFor="counter-given" className="shrink-0 text-body-sm font-medium text-fg">
          {t('counter.pay.given')}
        </label>
        <div className="relative min-w-0 flex-1" dir="ltr">
          <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-body-sm font-medium text-muted" aria-hidden="true">
            {symbol}
          </span>
          <input
            id="counter-given"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder={String(total)}
            className="money h-11 w-full rounded-md border border-border bg-surface-raised pe-3 text-end text-body text-fg focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/40"
            style={{ paddingLeft: `calc(${symbol.length}ch + 1.5rem)` }}
            value={given}
            onChange={(e) => onGiven(sanitizeMoney(e.target.value))}
          />
        </div>
      </div>
      {quick.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('counter.pay.quick')}>
          {quick.map((amount, i) => (
            <button
              key={amount}
              type="button"
              onClick={() => onGiven(String(amount))}
              className={cn(
                'money h-11 min-w-[4.5rem] flex-1 rounded-md border border-border bg-surface-raised px-2 text-body-sm font-semibold text-fg hover:bg-fg/5',
                focusRing
              )}
            >
              {i === 0 ? t('counter.pay.exact') : fmtCurr(amount, 0)}
            </button>
          ))}
        </div>
      )}
      <div
        className={cn(
          'flex items-center justify-between rounded-md px-3 py-1',
          cash.short > 0 ? 'bg-danger/10 text-danger' : 'bg-success/10 text-success'
        )}
        aria-live="polite"
      >
        <span className="text-body-sm font-semibold">
          {cash.short > 0 ? t('counter.pay.short') : t('counter.pay.change')}
        </span>
        <span className="money text-title-sm font-bold" data-testid="change-to-give">
          {fmtCurr(cash.short > 0 ? cash.short : cash.change)}
        </span>
      </div>
    </div>
  );
}
