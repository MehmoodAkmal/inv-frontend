import { cn } from '../../design-system';

/** Simple browser window around a desktop screenshot. */
export function BrowserFrame({ label, className, children }) {
  return (
    <div
      className={cn(
        'overflow-hidden rounded-xl border border-border bg-surface-raised shadow-card-lg',
        className
      )}
    >
      <div className="flex h-8 items-center gap-1.5 border-b border-border bg-surface px-3" aria-hidden="true">
        <span className="h-2.5 w-2.5 rounded-full bg-danger/50" />
        <span className="h-2.5 w-2.5 rounded-full bg-warning/50" />
        <span className="h-2.5 w-2.5 rounded-full bg-success/50" />
        {label && (
          <span className="mx-auto truncate rounded-md bg-surface-raised px-3 text-caption text-muted ring-1 ring-border">
            {label}
          </span>
        )}
        {label && <span className="w-9" />}
      </div>
      {children}
    </div>
  );
}

/** Phone outline around a phone-width screenshot. */
export function PhoneFrame({ className, children }) {
  return (
    <div className={cn('mx-auto w-full max-w-[15rem] rounded-[2.25rem] bg-fg/10 p-2 shadow-card-lg ring-1 ring-border', className)}>
      <div className="overflow-hidden rounded-[1.75rem] bg-surface-raised">{children}</div>
    </div>
  );
}
