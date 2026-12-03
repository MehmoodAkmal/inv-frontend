import { cn } from './cn';
import { badgeVariants } from './variants';

/** Small status label. Variants: neutral | primary | success | warning | danger | info. */
export default function Badge({ variant, className, ...props }) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
