import { cn } from './cn';

/** Raised panel. Use CardHeader / CardBody / CardFooter for consistent spacing. */
export default function Card({ as: Tag = 'section', className, ...props }) {
  return (
    <Tag
      className={cn(
        'rounded-lg border border-border bg-surface-raised text-fg shadow-sm',
        className
      )}
      {...props}
    />
  );
}

export function CardHeader({ title, description, action, className, children }) {
  return (
    <div
      className={cn(
        'flex items-start justify-between gap-3 border-b border-border px-4 py-3',
        className
      )}
    >
      <div className="min-w-0">
        {title && <h2 className="text-body font-semibold text-fg">{title}</h2>}
        {description && <p className="mt-0.5 text-body-sm text-muted">{description}</p>}
        {children}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function CardBody({ className, ...props }) {
  return <div className={cn('p-4', className)} {...props} />;
}

export function CardFooter({ className, ...props }) {
  return (
    <div
      className={cn(
        'flex items-center justify-end gap-2 border-t border-border px-4 py-3',
        className
      )}
      {...props}
    />
  );
}
