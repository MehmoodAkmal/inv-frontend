import { cn } from '../../design-system';
import { useIsDark } from './useIsDark';

// Natural sizes of the 1x files in public/landing/ (the @2x files are double).
const SIZES = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
};

/**
 * A real app screenshot that follows light/dark mode. Width and height are set
 * so the page does not jump while it loads; it is lazy unless `priority`.
 */
export default function Screenshot({ name, alt, kind = 'desktop', sizes = '100vw', priority = false, className }) {
  const dark = useIsDark();
  const { width, height } = SIZES[kind];
  const base = `/landing/${name}-${dark ? 'dark' : 'light'}`;
  return (
    <img
      src={`${base}.webp`}
      srcSet={`${base}.webp ${width}w, ${base}@2x.webp ${width * 2}w`}
      sizes={sizes}
      width={width}
      height={height}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : undefined}
      decoding="async"
      className={cn('block h-auto w-full', className)}
    />
  );
}
