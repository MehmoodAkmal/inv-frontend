import { useId } from 'react';
import { cn, focusRing } from './cn';

/**
 * Shared layout for Checkbox and Switch: a native checkbox inside a label row
 * at least 44px tall, so the whole row is the tap target.
 */
export function ToggleRow({ id, label, hint, error, className, disabled, children }) {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <label
        htmlFor={id}
        className={cn(
          'flex min-h-touch cursor-pointer items-center gap-3 text-body-sm font-medium text-fg',
          disabled && 'cursor-not-allowed opacity-60'
        )}
      >
        {children({
          'aria-describedby':
            [hint && !error && hintId, error && errorId].filter(Boolean).join(' ') || undefined,
          'aria-invalid': error ? true : undefined,
          'aria-errormessage': error ? errorId : undefined,
        })}
        <span>{label}</span>
      </label>
      {hint && !error && (
        <p id={hintId} className="ms-8 text-caption text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="ms-8 text-caption font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Tick box. `onChange(checked)` gets true / false. */
export default function Checkbox({
  label,
  hint,
  error,
  id,
  className,
  checked,
  onChange,
  disabled,
  ...props
}) {
  const autoId = useId();
  const controlId = id ?? autoId;
  return (
    <ToggleRow
      id={controlId}
      label={label}
      hint={hint}
      error={error}
      className={className}
      disabled={disabled}
    >
      {(aria) => (
        <input
          type="checkbox"
          id={controlId}
          checked={Boolean(checked)}
          disabled={disabled}
          onChange={(e) => onChange?.(e.target.checked)}
          className={cn(
            'h-5 w-5 shrink-0 cursor-pointer rounded border-border bg-surface-raised text-primary',
            'aria-[invalid=true]:border-danger disabled:cursor-not-allowed',
            focusRing
          )}
          {...aria}
          {...props}
        />
      )}
    </ToggleRow>
  );
}
