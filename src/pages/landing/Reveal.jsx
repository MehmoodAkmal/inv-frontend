import { useRef } from 'react';
import { cn } from '../../design-system';
import { useInView } from './useInView';

/**
 * Fades its content in the first time it is in view, from below (`up`), from
 * the start or end side (`start`, `end`: flipped in right to left) or growing
 * a little (`zoom`). It only hides anything under `.js-reveal` (see site.css),
 * so without JavaScript the content is simply there. With reduced motion it
 * only fades, it does not move. `index` staggers neighbours by 90 ms (up to 6).
 */
export default function Reveal({ as: Tag = 'div', index = 0, from = 'up', className, style, children, ...rest }) {
  const ref = useRef(null);
  const seen = useInView(ref);
  return (
    <Tag
      ref={ref}
      className={cn('reveal', `reveal-${from}`, seen && 'is-in', className)}
      style={{ ...style, '--reveal-i': Math.min(index, 5) }}
      {...rest}
    >
      {children}
    </Tag>
  );
}
