import { useEffect, useState } from 'react';

const DURATION_MS = 900;

/**
 * Counts from 0 up to `target` once `start` is true (ease out, 900 ms).
 * With reduced motion, or before it starts, it shows `target` at once.
 */
export function useCountUp(target, { start, reduced }) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (reduced || !start) return undefined;
    let raf = 0;
    let t0 = null;
    const tick = (now) => {
      if (t0 === null) t0 = now;
      const p = Math.min(1, (now - t0) / DURATION_MS);
      setProgress(p);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [start, reduced]);

  if (reduced) return target;
  return start ? Math.round(target * (1 - (1 - progress) ** 3)) : 0;
}
