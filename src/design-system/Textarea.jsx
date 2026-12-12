import Field from './Field';
import { controlClasses } from './controlClasses';
import { cn } from './cn';

/**
 * Multi-line text box with a label. `showCount` (with `maxLength`) shows
 * "12/300" under the box. `onChange` gets the normal change event.
 */
export default function Textarea({
  label,
  labelHidden,
  hint,
  error,
  required,
  id,
  className,
  textareaClassName,
  rows = 2,
  showCount = false,
  maxLength,
  value,
  ...props
}) {
  const count = String(value ?? '').length;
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
        <>
          <textarea
            rows={rows}
            maxLength={maxLength}
            value={value}
            className={cn(controlClasses, 'h-auto min-h-touch py-2', textareaClassName)}
            {...fieldProps}
            {...props}
          />
          {showCount && maxLength ? (
            <p className="money text-end text-caption text-muted" aria-hidden="true">
              {count}/{maxLength}
            </p>
          ) : null}
        </>
      )}
    </Field>
  );
}
