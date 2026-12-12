import { useId } from 'react';
import { cn } from './cn';

/**
 * Label + control + hint/error. The render prop receives the ids and aria props
 * the control needs: <Field label="Name">{(p) => <input {...p} />}</Field>
 *
 * - `labelHidden`: the label is only for screen readers (e.g. a search box with a placeholder).
 * - The error has a stable id (`<id>-error`) and is linked with aria-describedby and
 *   aria-errormessage. It is not a live region: FormError and moving focus to the
 *   first wrong field announce problems, so a form with many errors stays quiet.
 */
export default function Field({
  label,
  labelHidden = false,
  hint,
  error,
  required,
  id,
  className,
  children,
}) {
  const autoId = useId();
  const controlId = id ?? autoId;
  const hintId = `${controlId}-hint`;
  const errorId = `${controlId}-error`;
  const showHint = Boolean(hint) && !error;
  const describedBy = [showHint && hintId, error && errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && (
        <label
          htmlFor={controlId}
          className={cn('text-body-sm font-medium text-fg', labelHidden && 'sr-only')}
        >
          {label}
          {required && (
            <span className="ms-0.5 text-danger" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      {children({
        id: controlId,
        'aria-describedby': describedBy,
        'aria-invalid': error ? true : undefined,
        'aria-errormessage': error ? errorId : undefined,
        required,
      })}
      {showHint && (
        <p id={hintId} className="text-caption text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-caption font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
