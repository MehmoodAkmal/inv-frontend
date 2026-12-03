import { useId } from 'react';
import { cn } from './cn';

/**
 * Label + control + hint/error. The render prop receives the ids and aria props
 * the control needs: <Field label="Name">{(p) => <input {...p} />}</Field>
 */
export default function Field({ label, hint, error, required, id, className, children }) {
  const autoId = useId();
  const controlId = id ?? autoId;
  const hintId = hint ? `${controlId}-hint` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && (
        <label htmlFor={controlId} className="text-body-sm font-medium text-fg">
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
        required,
      })}
      {hint && !error && (
        <p id={hintId} className="text-caption text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-caption font-medium text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
