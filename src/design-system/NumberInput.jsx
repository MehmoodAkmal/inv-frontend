import { useTranslation } from 'react-i18next';
import Field from './Field';
import { controlClasses } from './controlClasses';
import { cn } from './cn';

/** Digits and one decimal point, at most `decimals` places after it. */
function sanitizeDecimal(raw, decimals) {
  const cleaned = String(raw ?? '').replace(/[^\d.]/g, '');
  const [whole, ...rest] = cleaned.split('.');
  if (!rest.length) return whole;
  return `${whole}.${rest.join('').slice(0, decimals)}`;
}

/**
 * Number box with the phone's number keypad. Numbers read left to right, also in Urdu.
 * `onChange(value)` gets a cleaned string: digits only for decimals={0} (default),
 * up to n decimals for decimals={n} (2 for money-like numbers, 3 for kg / litres). `min`/`max` are shown as a hint when
 * `rangeHint` is set and there is no other hint (the form's rules do the checking).
 */
export default function NumberInput({
  label,
  labelHidden,
  hint,
  error,
  required,
  id,
  className,
  inputClassName,
  value,
  onChange,
  decimals = 0,
  min,
  max,
  rangeHint = false,
  ...props
}) {
  const { t } = useTranslation();
  const clean = (raw) =>
    decimals > 0 ? sanitizeDecimal(raw, decimals) : String(raw ?? '').replace(/[^\d]/g, '');

  let shownHint = hint;
  if (!shownHint && rangeHint) {
    if (min !== undefined && max !== undefined) shownHint = t('validation.between', { min, max });
    else if (min !== undefined) shownHint = t('validation.atLeast', { min });
    else if (max !== undefined) shownHint = t('validation.atMost', { max });
  }

  return (
    <Field
      label={label}
      labelHidden={labelHidden}
      hint={shownHint}
      error={error}
      required={required}
      id={id}
      className={className}
    >
      {(fieldProps) => (
        <input
          type="text"
          inputMode={decimals > 0 ? 'decimal' : 'numeric'}
          pattern={decimals > 0 ? undefined : '[0-9]*'}
          autoComplete="off"
          dir="ltr"
          className={cn(controlClasses, 'money text-end', inputClassName)}
          value={value ?? ''}
          onChange={(e) => onChange?.(clean(e.target.value))}
          {...fieldProps}
          {...props}
        />
      )}
    </Field>
  );
}
