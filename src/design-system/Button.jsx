import { Slot } from '@radix-ui/react-slot';
import { cn } from './cn';
import { buttonVariants } from './variants';
import Spinner from './Spinner';

/**
 * Button. Variants: primary | secondary | ghost | danger. Sizes: sm | md | lg | icon.
 * `loading` disables the button and shows a spinner. `asChild` renders the child
 * element (e.g. a router <Link>) with button styles.
 */
export default function Button({
  variant,
  size,
  loading = false,
  disabled,
  asChild = false,
  className,
  children,
  type = 'button',
  ...props
}) {
  const classes = cn(buttonVariants({ variant, size }), className);
  if (asChild) {
    return (
      <Slot className={classes} {...props}>
        {children}
      </Slot>
    );
  }
  return (
    <button
      type={type}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
}
