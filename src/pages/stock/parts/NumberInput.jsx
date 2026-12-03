import { Field, cn, controlClasses } from '../../../design-system';

/** Whole-number box (numeric keypad on phones). `onChange` gets the digits only. */
export default function NumberInput({ label, hint, error, required, className, inputClassName, value, onChange, ...props }) {
  return (
    <Field label={label} hint={hint} error={error} required={required} className={className}>
      {(fieldProps) => (
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          dir="ltr"
          className={cn(controlClasses, 'money text-end', inputClassName)}
          value={value ?? ''}
          onChange={(e) => onChange?.(e.target.value.replace(/[^\d]/g, ''))}
          {...fieldProps}
          {...props}
        />
      )}
    </Field>
  );
}
