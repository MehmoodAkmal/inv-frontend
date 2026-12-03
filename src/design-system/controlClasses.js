import { cn } from './cn';

/** Shared look for text inputs, selects and date fields. */
export const controlClasses = cn(
  'h-11 w-full rounded-md border border-border bg-surface-raised px-3 text-body-sm text-fg',
  'placeholder:text-muted disabled:cursor-not-allowed disabled:opacity-60',
  'focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/40',
  'aria-[invalid=true]:border-danger aria-[invalid=true]:focus:ring-danger/40'
);
