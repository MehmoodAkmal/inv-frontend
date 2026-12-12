import { useId } from 'react';
import { cn, focusRing } from './cn';

/**
 * A set of choices where only one can be picked: native radios in a
 * fieldset with a legend. `onChange(value)` gets the chosen value.
 * options: [{ value: 'cash', label: 'Cash', hint?: string, disabled?: bool }]
 * `ref` lands on the first radio (so a form can focus it).
 */
export default function RadioGroup({
  label,
  hint,
  error,
  required,
  name,
  value,
  onChange,
  onBlur,
  options = [],
  className,
  orientation = 'vertical',
  disabled,
  ref,
}) {
  const autoId = useId();
  const groupName = name ?? autoId;
  const hintId = `${autoId}-hint`;
  const errorId = `${autoId}-error`;
  return (
    <fieldset
      className={cn('flex flex-col gap-1.5', className)}
      aria-describedby={
        [hint && !error && hintId, error && errorId].filter(Boolean).join(' ') || undefined
      }
      aria-invalid={error ? true : undefined}
      disabled={disabled}
    >
      {label && (
        <legend className="mb-1 text-body-sm font-medium text-fg">
          {label}
          {required && (
            <span className="ms-0.5 text-danger" aria-hidden="true">
              *
            </span>
          )}
        </legend>
      )}
      <div
        className={cn(
          'flex gap-x-4',
          orientation === 'vertical' ? 'flex-col' : 'flex-row flex-wrap'
        )}
      >
        {options.map((opt, i) => {
          const optId = `${autoId}-${i}`;
          return (
            <label
              key={opt.value}
              htmlFor={optId}
              className={cn(
                'flex min-h-touch cursor-pointer items-center gap-3 text-body-sm text-fg',
                opt.disabled && 'cursor-not-allowed opacity-60'
              )}
            >
              <input
                type="radio"
                id={optId}
                ref={i === 0 ? ref : undefined}
                name={groupName}
                value={opt.value}
                checked={value === opt.value}
                disabled={opt.disabled}
                onChange={() => onChange?.(opt.value)}
                onBlur={onBlur}
                aria-invalid={error ? true : undefined}
                className={cn(
                  'h-5 w-5 shrink-0 cursor-pointer border-border bg-surface-raised text-primary',
                  'aria-[invalid=true]:border-danger',
                  focusRing
                )}
              />
              <span className="flex flex-col">
                <span className="font-medium">{opt.label}</span>
                {opt.hint && <span className="text-caption text-muted">{opt.hint}</span>}
              </span>
            </label>
          );
        })}
      </div>
      {hint && !error && (
        <p id={hintId} className="text-caption text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-caption font-medium text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
