import { useState } from 'react';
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
 * `onChange(value)` gets a cleaned string: a whole number for decimals={0} (default; a fraction
 * typed there stays in the box until it is left, and is ignored: 2.5 never becomes 25),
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
  onBlur,
  ...props
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(null); // a whole number with a dot in it, as typed
  const change = (raw) => {
    const text = sanitizeDecimal(raw, decimals || 3);
    const [whole, fraction] = text.split('.');
    const dotted = decimals === 0 && fraction !== undefined;
    setDraft(dotted ? text : null);
    if (!dotted) onChange?.(text);
    else if (Number(fraction) === 0) onChange?.(whole);
  };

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
          value={draft ?? value ?? ''}
          onChange={(e) => change(e.target.value)}
          onBlur={(e) => {
            setDraft(null);
            onBlur?.(e);
          }}
          {...fieldProps}
          {...props}
        />
      )}
    </Field>
  );
}
