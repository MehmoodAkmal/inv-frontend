import { useRef } from 'react';
import { cn } from '../../design-system';
import { useInView } from './useInView';

/**
 * Fades its content in and lifts it 12 px the first time it is in view. It
 * only hides anything under `.js-reveal` (see site.css), so without JavaScript
 * or with reduced motion the content is simply there. `index` staggers
 * neighbours by 60 ms (up to 6).
 */
export default function Reveal({ as: Tag = 'div', index = 0, className, style, children, ...rest }) {
  const ref = useRef(null);
  const seen = useInView(ref);
  return (
    <Tag
      ref={ref}
      className={cn('reveal', seen && 'is-in', className)}
      style={{ ...style, '--reveal-i': Math.min(index, 5) }}
      {...rest}
    >
      {children}
    </Tag>
  );
}
