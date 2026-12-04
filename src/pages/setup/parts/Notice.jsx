import { cn } from '../../../design-system';

const TONES = {
  info: 'border-info/30 bg-info/10 text-fg',
  warning: 'border-warning/30 bg-warning/10 text-fg',
  danger: 'border-danger/30 bg-danger/10 text-fg',
  success: 'border-success/30 bg-success/10 text-fg',
};

/** Coloured message box. role="alert" for errors so screen readers announce them. */
export default function Notice({ tone = 'info', title, children, className }) {
  return (
    <div role={tone === 'danger' ? 'alert' : undefined} className={cn('rounded-md border p-3 text-body-sm', TONES[tone], className)}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={cn(title && 'mt-1')}>{children}</div>}
    </div>
  );
}
