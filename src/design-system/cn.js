import { clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// Teach tailwind-merge about our custom type scale so `text-body` and `text-muted`
// are not treated as the same kind of class.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: ['caption', 'body-sm', 'body', 'title-sm', 'title', 'display'] }],
    },
  },
});

/** Join class names, letting later Tailwind classes win over earlier ones. */
export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

/** Visible keyboard focus ring shared by all interactive components. */
export const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ' +
  'focus-visible:ring-offset-2 focus-visible:ring-offset-surface';
