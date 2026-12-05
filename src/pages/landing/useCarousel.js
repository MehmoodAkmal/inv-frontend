import { useCallback, useEffect, useState } from 'react';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';

/**
 * Slide position for a carousel that wraps around at both ends.
 * Autoplay is off unless `autoplayMs` is given; even then it never runs for
 * people who prefer reduced motion, and it pauses while the pointer or the
 * keyboard focus is inside the carousel (spread `pauseProps` on its root).
 */
export function useCarousel(count, { autoplayMs = 0 } = {}) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const reducedMotion = usePrefersReducedMotion();

  const goTo = useCallback((i) => setIndex(((i % count) + count) % count), [count]);
  const next = useCallback(() => setIndex((i) => (i + 1) % count), [count]);
  const prev = useCallback(() => setIndex((i) => (i - 1 + count) % count), [count]);

  const playing = autoplayMs > 0 && count > 1 && !paused && !reducedMotion;

  useEffect(() => {
    if (!playing) return undefined;
    const id = window.setInterval(next, autoplayMs);
    return () => window.clearInterval(id);
  }, [playing, autoplayMs, next]);

  const pauseProps = {
    onMouseEnter: () => setPaused(true),
    onMouseLeave: () => setPaused(false),
    onFocus: () => setPaused(true),
    onBlur: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget)) setPaused(false);
    },
  };

  return { index, goTo, next, prev, playing, pauseProps };
}
