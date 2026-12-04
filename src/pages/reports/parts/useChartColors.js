import { useEffect, useMemo, useState } from 'react';

/** "79 70 229" (token channels) -> "rgba(79, 70, 229, 1)". */
export function channelsToRgba(channels, alpha = 1) {
  const parts = String(channels ?? '')
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
  if (parts.length < 3 || parts.some((n) => !Number.isFinite(n))) return `rgba(100, 116, 139, ${alpha})`;
  return `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, ${alpha})`;
}

/**
 * Chart colours read from the design tokens (CSS variables on <html>), read
 * again when the theme class changes. names: ['primary', 'success', …].
 */
export function useChartColors(names) {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return undefined;
    const observer = new MutationObserver(() => setVersion((v) => v + 1));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  const key = names.join('|');
  return useMemo(() => {
    const style = getComputedStyle(document.documentElement);
    const read = (name, alpha = 1) => channelsToRgba(style.getPropertyValue(`--${name}`), alpha);
    return { ...Object.fromEntries(key.split('|').map((n) => [n, read(n)])), read, version };
  }, [key, version]);
}
