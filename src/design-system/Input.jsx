import Field from './Field';
import { controlClasses } from './controlClasses';
import { cn } from './cn';

/** Text input with label, optional hint and error message. */
export default function Input({
  label,
  labelHidden,
  hint,
  error,
  required,
  id,
  className,
  inputClassName,
  type = 'text',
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
          type={type}
          className={cn(controlClasses, inputClassName)}
          {...fieldProps}
          {...props}
        />
      )}
    </Field>
  );
}
