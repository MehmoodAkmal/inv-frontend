import { cn } from './cn';

/**
 * Top of every page: title, optional description, and slots for the period
 * picker, branch picker and the page's main action (e.g. "Add product").
 */
export default function PageHeader({ title, description, period, branch, actions, className }) {
  const hasTools = period || branch || actions;
  return (
    <header
      className={cn(
        'flex flex-col gap-4 pb-4 md:flex-row md:items-end md:justify-between',
        className
      )}
    >
      <div className="min-w-0">
        <h1 className="text-title font-bold tracking-tight text-fg">{title}</h1>
        {description && <p className="mt-1 text-body-sm text-muted">{description}</p>}
      </div>
      {hasTools && (
        <div className="flex flex-wrap items-center gap-2">
          {period}
          {branch}
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
    </header>
  );
}
