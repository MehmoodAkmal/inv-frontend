import { Field, cn, controlClasses, sanitizeMoney } from '../../design-system';
import { useCurrency } from '../../utils/currency';

/** Large money box for the counted cash (numeric keypad on phones). */
export default function CashInput({ label, hint, error, value, onChange, className, ...props }) {
  const { symbol } = useCurrency();
  return (
    <Field label={label} hint={hint} error={error} className={className}>
      {(fieldProps) => (
        <div className="relative" dir="ltr">
          <span
            className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 text-body font-semibold text-muted"
            aria-hidden="true"
          >
            {symbol}
          </span>
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            className={cn(controlClasses, 'money h-16 text-right text-display font-bold')}
            style={{ paddingLeft: `calc(${symbol.length}ch + 2rem)` }}
            value={value ?? ''}
            onChange={(e) => onChange?.(sanitizeMoney(e.target.value))}
            {...fieldProps}
            {...props}
          />
        </div>
      )}
    </Field>
  );
}
