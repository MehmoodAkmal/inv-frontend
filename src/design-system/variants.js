import { cva } from 'class-variance-authority';
import { cn, focusRing } from './cn';

// Small sizes grow to 44px on touch screens.
const COARSE_44 = '[@media(pointer:coarse)]:min-h-touch [@media(pointer:coarse)]:min-w-touch';

export const buttonVariants = cva(
  [
    'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-md',
    'font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50',
    focusRing,
  ],
  {
    variants: {
      variant: {
        primary: 'bg-primary text-primary-foreground hover:bg-primary/90',
        secondary: 'border border-border bg-surface-raised text-fg hover:bg-surface',
        ghost: 'text-fg hover:bg-fg/5',
        danger: 'bg-danger text-danger-foreground hover:bg-danger/90',
      },
      size: {
        sm: cn('h-9 px-3 text-body-sm', COARSE_44),
        md: 'h-11 px-4 text-body-sm',
        lg: 'h-12 px-6 text-body',
        icon: 'h-11 w-11 p-0',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  }
);

export const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-caption font-semibold ring-1 ring-inset',
  {
    variants: {
      variant: {
        neutral: 'bg-fg/5 text-muted ring-fg/10',
        primary: 'bg-primary/10 text-primary ring-primary/25',
        success: 'bg-success/10 text-success ring-success/25',
        warning: 'bg-warning/10 text-warning ring-warning/25',
        danger: 'bg-danger/10 text-danger ring-danger/25',
        info: 'bg-info/10 text-info ring-info/25',
      },
    },
    defaultVariants: { variant: 'neutral' },
  }
);
