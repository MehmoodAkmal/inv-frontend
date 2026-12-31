import { useLayoutEffect, useRef } from 'react';

/**
 * Holds everything above the buttons of a small Counter box. It may grow (a
 * warning appears) but never gets shorter again while the box is open, so the
 * buttons do not move away from the finger when a line goes.
 */
export default function KeepsHeight({ children, className }) {
  const box = useRef(null);
  const tallest = useRef(0);
  // After every change, before it is drawn
  useLayoutEffect(() => {
    const el = box.current;
    el.style.minHeight = '';
    tallest.current = Math.max(tallest.current, el.offsetHeight);
    el.style.minHeight = `${tallest.current}px`;
  });
  return (
    <div ref={box} className={className} data-testid="keeps-height">
      {children}
    </div>
  );
}
