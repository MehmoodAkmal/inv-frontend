import { useId } from 'react';
import { ToggleRow } from './Checkbox';
import { cn, focusRing } from './cn';

/**
 * On / off switch: a native checkbox with role="switch" (works with keyboard and
 * screen readers). `onChange(checked)` gets true / false.
 */
export default function Switch({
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
        <span className="relative inline-flex h-6 w-11 shrink-0 items-center">
          <input
            type="checkbox"
            role="switch"
            id={controlId}
            checked={Boolean(checked)}
            aria-checked={Boolean(checked)}
            disabled={disabled}
            onChange={(e) => onChange?.(e.target.checked)}
            className={cn(
              'peer absolute inset-0 h-full w-full cursor-pointer appearance-none rounded-full border-0 bg-border bg-none checked:bg-none',
              'checked:bg-primary disabled:cursor-not-allowed checked:hover:bg-primary checked:focus:bg-primary',
              focusRing
            )}
            {...aria}
            {...props}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute start-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5 rtl:peer-checked:-translate-x-5"
          />
        </span>
      )}
    </ToggleRow>
  );
}
