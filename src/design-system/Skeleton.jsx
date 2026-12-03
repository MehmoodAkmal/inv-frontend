import { cn } from './cn';

/** Grey placeholder block shown while data loads. */
export default function Skeleton({ className, ...props }) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse rounded-md bg-fg/10 motion-reduce:animate-none', className)}
      {...props}
    />
  );
}
