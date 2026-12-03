import { cn } from './cn';

/** Small spinning circle. Decorative: pair it with visible or screen-reader text. */
export default function Spinner({ className }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent',
        'motion-reduce:animate-none',
        className
      )}
    />
  );
}
