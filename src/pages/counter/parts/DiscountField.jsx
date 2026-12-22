import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../../../design-system';
import { sanitizeMoney } from '../../../design-system/money';
import { useCurrency } from '../../../utils/currency';
import { discountProblem, discountWarning } from '../discountRules';

/**
 * Discount as an amount or a percent of the subtotal. Under the box: the most
 * this person may give (limit, in percent; none for the owner) and, when the
 * typed discount cannot be used, why. Offline, a discount over the limit is
 * allowed but the owner will review the sale.
 */
export default function DiscountField({
  discount,
  amount,
  subtotal = 0,
  total = 0,
  limit = null,
  online = true,
  onChange,
}) {
  const { t } = useTranslation();
  const { symbol, fmtCurr } = useCurrency();
  const modeButton = (mode, label) => (
    <button
      type="button"
      aria-pressed={discount.mode === mode}
      onClick={() => onChange({ mode })}
      className={cn(
        'h-12 min-w-12 px-3 text-body-sm font-semibold',
        discount.mode === mode
          ? 'bg-primary text-primary-foreground'
          : 'bg-surface-raised text-fg hover:bg-fg/5',
        focusRing
      )}
    >
      <span dir="ltr">{label}</span>
    </button>
  );
  const problem = discountProblem({ subtotal, total, discount, limit, enforceLimit: online });
  const warning = problem ? null : discountWarning({ subtotal, discount, limit, online });
  const note = problem ?? warning;
  const describedBy = note
    ? 'counter-discount-note'
    : limit !== null
      ? 'counter-discount-limit'
      : undefined;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <label htmlFor="counter-discount" className="shrink-0 text-body-sm font-medium text-fg">
          {t('counter.cart.discount')}
        </label>
        <div
          className="flex shrink-0 overflow-hidden rounded-md border border-border"
          role="group"
          aria-label={t('counter.cart.discountType')}
        >
          {modeButton('amount', symbol)}
          {modeButton('percent', '%')}
        </div>
        <input
          id="counter-discount"
          type="text"
          inputMode="decimal"
          dir="ltr"
          autoComplete="off"
          placeholder="0"
          className="money h-12 w-full min-w-0 rounded-md border border-border bg-surface-raised px-3 text-end text-body text-fg focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/40"
          value={discount.value}
          aria-invalid={problem ? true : undefined}
          aria-describedby={describedBy}
          onChange={(e) => onChange({ value: sanitizeMoney(e.target.value) })}
        />
        {discount.mode === 'percent' && amount > 0 && (
          <span className="money shrink-0 text-caption text-muted">−{fmtCurr(amount)}</span>
        )}
      </div>
      {note ? (
        <p
          id="counter-discount-note"
          role={problem ? 'alert' : 'status'}
          className={cn('text-caption font-medium', problem ? 'text-danger' : 'text-warning')}
          data-testid="discount-note"
        >
          {t(`counter.errors.${note}`, { limit })}
        </p>
      ) : (
        limit !== null && (
          <p
            id="counter-discount-limit"
            className="text-caption text-muted"
            data-testid="discount-limit"
          >
            {t('counter.discount.limit', { limit })}
          </p>
        )
      )}
    </div>
  );
}
