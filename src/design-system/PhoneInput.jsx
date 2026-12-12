import Field from './Field';
import { controlClasses } from './controlClasses';
import { cn } from './cn';

/**
 * Phone number field: phone keypad, reads left to right, placeholder "03xx xxxxxxx".
 * Keeps digits, spaces, + - ( ); spaces at the start and end are removed when
 * leaving the field. The number is not rewritten (no +92 conversion).
 * `onChange(value)` gets the string.
 */
export default function PhoneInput({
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
  onBlur,
  placeholder = '03xx xxxxxxx',
  ...props
}) {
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
        <input
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          dir="ltr"
          placeholder={placeholder}
          className={cn(controlClasses, 'money text-start', inputClassName)}
          value={value ?? ''}
          onChange={(e) =>
            onChange?.(e.target.value.replace(/[^\d+\-() ]/g, '').replace(/^\s+/, ''))
          }
          onBlur={(e) => {
            const raw = value ?? '';
            if (raw !== raw.trim()) onChange?.(raw.trim());
            onBlur?.(e);
          }}
          {...fieldProps}
          {...props}
        />
      )}
    </Field>
  );
}
