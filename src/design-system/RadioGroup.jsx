import { useId } from 'react';
import { cn, focusRing } from './cn';

/**
 * A set of choices where only one can be picked: native radios in a
 * fieldset with a legend. `onChange(value)` gets the chosen value.
 * options: [{ value: 'cash', label: 'Cash', hint?: string, disabled?: bool }]
 * `ref` lands on the first radio (so a form can focus it).
 * variant="pills": small rounded pills in a row, with the label beside them.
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
  variant,
  ref,
}) {
  const autoId = useId();
  const groupName = name ?? autoId;
  const hintId = `${autoId}-hint`;
  const errorId = `${autoId}-error`;
  const pills = variant === 'pills';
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
        <legend className={pills ? 'sr-only' : 'mb-1 text-body-sm font-medium text-fg'}>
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
          'flex',
          pills ? 'flex-row flex-wrap items-center gap-1.5' : 'gap-x-4',
          !pills && (orientation === 'vertical' ? 'flex-col' : 'flex-row flex-wrap')
        )}
      >
        {/* The legend can't sit in a flex row, so the pills show the label again, hidden from screen readers */}
        {pills && label && (
          <span className="text-caption font-medium text-muted" aria-hidden="true">
            {label}
          </span>
        )}
        {options.map((opt, i) => {
          const optId = `${autoId}-${i}`;
          return (
            <label
              key={opt.value}
              htmlFor={optId}
              className={cn(
                'flex min-h-touch cursor-pointer items-center text-fg',
                pills ? 'text-caption' : 'gap-3 text-body-sm',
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
                className={
                  pills
                    ? 'peer sr-only'
                    : cn(
                        'h-5 w-5 shrink-0 cursor-pointer border-border bg-surface-raised text-primary',
                        'aria-[invalid=true]:border-danger',
                        focusRing
                      )
                }
              />
              <span
                className={cn(
                  'flex flex-col',
                  pills && 'rounded-full border px-3 py-1.5 peer-focus-visible:ring-2 peer-focus-visible:ring-ring',
                  pills && (value === opt.value ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-surface-raised hover:bg-fg/5')
                )}
              >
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
