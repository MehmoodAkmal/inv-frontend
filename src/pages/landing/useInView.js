import { useEffect, useState } from 'react';

// One shared observer for the whole page. A section is shown once, at 15
// percent in view, and then it is no longer watched.
const waiting = new Map();
let observer = null;

function watch(el, onSeen) {
  if (!observer) {
    observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const cb = waiting.get(entry.target);
          unwatch(entry.target);
          cb?.();
        });
      },
      { threshold: 0.15 }
    );
  }
  waiting.set(el, onSeen);
  observer.observe(el);
}

function unwatch(el) {
  observer?.unobserve(el);
  waiting.delete(el);
  if (observer && waiting.size === 0) {
    observer.disconnect();
    observer = null;
  }
}

/**
 * True once the element has been in view. Without IntersectionObserver
 * (old browsers, crawlers) it is true at once, so nothing stays hidden.
 */
export function useInView(ref) {
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current;
    if (seen || !el) return undefined;
    watch(el, () => setSeen(true));
    return () => unwatch(el);
  }, [ref, seen]);
  return seen;
}
