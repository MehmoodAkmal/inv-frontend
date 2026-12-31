import { useTranslation } from 'react-i18next';
import { cn } from './cn';
import '../i18n';

/**
 * Smart Counter POS logo mark: a white till screen with a tick, standing on an
 * amber counter, on an indigo tile. The colours are fixed on purpose: the logo
 * looks the same in light and dark mode, so it does not use theme tokens.
 * Same shapes as public/app-icon-rounded-v2.svg. Static copies for places
 * outside React live in public/ (logo.svg, logo-white.svg, favicon.svg,
 * app-icon*.svg).
 */
export function LogoMark({ className, title }) {
  return (
    <svg
      viewBox="0 0 512 512"
      className={cn('h-8 w-8 shrink-0', className)}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <rect width="512" height="512" rx="112" fill="#4F46E5" />
      <rect x="112" y="108" width="288" height="196" rx="38" fill="#fff" />
      <path d="M230 290h52v70h-52z" fill="#fff" />
      <path
        d="M192 206l44 44 84-88"
        fill="none"
        stroke="#4F46E5"
        strokeWidth="36"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="80" y="346" width="352" height="58" rx="29" fill="#FBBF24" />
    </svg>
  );
}

/**
 * "Smart Counter" / "سمارٹ کاؤنٹر" with the second word in the brand colour,
 * then a small "POS" tag (the same in both languages). Where space is tight,
 * hide the tag with tagClassName, e.g. "hidden sm:inline-flex".
 */
export function BrandName({ className, tagClassName }) {
  const { t } = useTranslation();
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap font-bold tracking-tight', className)}>
      <span>
        {t('app.nameMain')} <span className="text-primary">{t('app.nameAccent')}</span>
      </span>{' '}
      <span
        dir="ltr"
        className={cn(
          'inline-flex h-4 shrink-0 items-center rounded bg-primary px-1 text-[10px] font-bold leading-none tracking-wide text-primary-foreground',
          tagClassName
        )}
      >
        POS
      </span>
    </span>
  );
}

/** Mark + name side by side, with an optional tagline. */
export default function Logo({ size = 'md', showTagline = false, className, tagClassName }) {
  const { t } = useTranslation();
  const mark = size === 'lg' ? 'h-12 w-12' : size === 'sm' ? 'h-7 w-7' : 'h-9 w-9';
  const text = size === 'lg' ? 'text-title' : size === 'sm' ? 'text-body' : 'text-title-sm';
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark className={mark} />
      <span className="flex flex-col leading-tight">
        <BrandName className={cn(text, 'text-fg')} tagClassName={tagClassName} />
        {showTagline && <span className="text-caption text-muted">{t('app.tagline')}</span>}
      </span>
    </span>
  );
}
