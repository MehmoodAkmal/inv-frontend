import Field from './Field';
import { controlClasses } from './controlClasses';
import { cn } from './cn';

/**
 * Date (or month) field. `value` is "YYYY-MM-DD" ("YYYY-MM" for type="month"),
 * '' when empty; `onChange(value)` gets the same format. Dates always read
 * left to right, also in Urdu. Use todayKarachi() for "today" defaults and max.
 * `action`: an optional button shown next to the box (e.g. "Clear").
 */
export default function DateInput({
  label,
  labelHidden,
  hint,
  error,
  required,
  id,
  className,
  inputClassName,
  type = 'date',
  value,
  onChange,
  min,
  max,
  action,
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
      {(fieldProps) => {
        const input = (
          <input
            type={type === 'month' ? 'month' : 'date'}
            dir="ltr"
            className={cn(controlClasses, 'money text-start', inputClassName)}
            value={value ?? ''}
            min={min}
            max={max}
            onChange={(e) => onChange?.(e.target.value)}
            {...fieldProps}
            {...props}
          />
        );
        return action ? (
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">{input}</div>
            {action}
          </div>
        ) : (
          input
        );
      }}
    </Field>
  );
}
