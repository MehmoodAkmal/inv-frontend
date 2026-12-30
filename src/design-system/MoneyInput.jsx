import Field from './Field';
import { controlClasses } from './controlClasses';
import { cn } from './cn';
import { useCurrency } from '../utils/currency';
import { sanitizeMoney, shownMoney } from './money';

/**
 * Money amount input. Shows the organisation's currency symbol (from the
 * signed-in user's currency settings). `value` is a string, shown with at most
 * 2 decimals (see keepSaved for a cost that has more); `onChange(value)`
 * receives the cleaned string, e.g. "1250.5". Other props (`ref`, `onBlur`,
 * `name`…) go to the input itself.
 */
export default function MoneyInput({
  label,
  labelHidden,
  hint,
  error,
  required,
  id,
  value,
  onChange,
  currencySymbol,
  className,
  ...props
}) {
  const { symbol: orgSymbol } = useCurrency();
  const symbol = currencySymbol ?? orgSymbol;

  return (
    <Field
      label={label}
      labelHidden={labelHidden}
      hint={hint}
      error={error}
      required={required}
      id={id}
      className={className}
    >
      {(fieldProps) => (
        <div className="relative" dir="ltr">
          <span
            className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-body-sm font-medium text-muted"
            aria-hidden="true"
          >
            {symbol}
          </span>
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            className={cn(controlClasses, 'money text-right')}
            style={{ paddingLeft: `calc(${symbol.length}ch + 1.5rem)` }}
            value={shownMoney(value)}
            onChange={(e) => onChange?.(sanitizeMoney(e.target.value))}
            {...fieldProps}
            {...props}
          />
        </div>
      )}
    </Field>
  );
}
