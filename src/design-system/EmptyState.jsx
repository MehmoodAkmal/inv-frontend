import { cn } from './cn';
import Button from './Button';

/**
 * Friendly "nothing here yet" panel with a next step.
 * action: { label, onClick } or any node (e.g. <Button asChild><Link/></Button>).
 */
export default function EmptyState({ icon, title, message, action, className }) {
  const actionNode =
    action && action.label ? <Button onClick={action.onClick}>{action.label}</Button> : action;
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-surface-raised px-6 py-12 text-center',
        className
      )}
    >
      {icon && (
        <div
          className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary"
          aria-hidden="true"
        >
          {icon}
        </div>
      )}
      {title && <h2 className="text-body font-semibold text-fg">{title}</h2>}
      {message && <p className="max-w-sm text-body-sm text-muted">{message}</p>}
      {actionNode && <div className="mt-2">{actionNode}</div>}
    </div>
  );
}
