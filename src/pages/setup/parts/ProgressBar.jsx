import { cn } from '../../../design-system';

/** Thin progress bar. value/max are numbers; label is read by screen readers. */
export default function ProgressBar({ value, max, label, className }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-label={label}
      className={cn('h-2 w-full overflow-hidden rounded-full bg-border', className)}
    >
      <div className="h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
    </div>
  );
}
