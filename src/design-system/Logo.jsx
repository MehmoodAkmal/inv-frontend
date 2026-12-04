import { useTranslation } from 'react-i18next';
import { cn } from './cn';
import '../i18n';

/**
 * Dukaan Plus logo mark: a shop awning over a shopfront with a "+" inside.
 * Drawn with theme tokens, so it follows light/dark automatically.
 *   tone="brand"  indigo mark for light surfaces (the default)
 *   tone="white"  white mark for use on the primary colour
 * Static copies for places outside React live in public/ (logo.svg,
 * logo-white.svg, favicon.svg, app-icon*.svg).
 */
export function LogoMark({ tone = 'brand', className, title }) {
  const white = tone === 'white';
  return (
    <svg
      viewBox="0 0 64 64"
      className={cn('h-8 w-8 shrink-0', className)}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <path
        d="M8 22V15a6 6 0 0 1 6-6h36a6 6 0 0 1 6 6v7a6 6 0 0 1-12 0a6 6 0 0 1-12 0a6 6 0 0 1-12 0a6 6 0 0 1-12 0z"
        className={white ? 'fill-white' : 'fill-primary'}
      />
      <rect
        x="12"
        y="30"
        width="40"
        height="27"
        rx="4"
        fill="none"
        strokeWidth="3.5"
        className={white ? 'stroke-white' : 'stroke-primary'}
      />
      <path
        d="M32 36v15M24.5 43.5h15"
        strokeWidth="5"
        strokeLinecap="round"
        className={white ? 'stroke-white/75' : 'stroke-primary/55'}
      />
    </svg>
  );
}

/** "Dukaan Plus" / "دکان پلس" with the second word in the brand colour. */
export function BrandName({ className, accentClassName = 'text-primary' }) {
  const { t } = useTranslation();
  return (
    <span className={cn('font-bold tracking-tight', className)}>
      {t('app.nameMain')} <span className={accentClassName}>{t('app.nameAccent')}</span>
    </span>
  );
}

/** Mark + name side by side, with an optional tagline. */
export default function Logo({ tone = 'brand', size = 'md', showTagline = false, className }) {
  const { t } = useTranslation();
  const mark = size === 'lg' ? 'h-12 w-12' : size === 'sm' ? 'h-7 w-7' : 'h-9 w-9';
  const text = size === 'lg' ? 'text-title' : size === 'sm' ? 'text-body' : 'text-title-sm';
  const white = tone === 'white';
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark tone={tone} className={mark} />
      <span className="flex flex-col leading-tight">
        <BrandName
          className={cn(text, white ? 'text-white' : 'text-fg')}
          accentClassName={white ? 'text-white/80' : 'text-primary'}
        />
        {showTagline && (
          <span className={cn('text-caption', white ? 'text-white/80' : 'text-muted')}>{t('app.tagline')}</span>
        )}
      </span>
    </span>
  );
}
