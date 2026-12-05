import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BrandName, LogoMark, buttonVariants, cn, focusRing } from '../../design-system';
import LanguageSwitch from '../../navigation/LanguageSwitch';
import ThemeSwitch from '../../navigation/ThemeSwitch';
import CtaLink from './CtaLink';
import MobileMenu from './MobileMenu';
import { CONTAINER } from './Section';
import { NAV_LINKS } from './data/content';
import { useDashboardLink } from './useDashboardLink';

/** Sticky top bar: logo, section links, language and theme, sign in / start. */
export default function Header() {
  const { t } = useTranslation();
  const dashboard = useDashboardLink();
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface-raised/95 backdrop-blur supports-[backdrop-filter]:bg-surface-raised/80">
      <div className={cn(CONTAINER, 'flex h-16 items-center justify-between gap-2')}>
        <Link
          to="/"
          aria-label={t('landing.nav.home')}
          className={cn('flex min-h-touch shrink-0 items-center gap-2 rounded-md', focusRing)}
        >
          <LogoMark className="h-8 w-8" />
          <BrandName className="text-body text-fg sm:text-title-sm" />
        </Link>

        <nav aria-label={t('landing.nav.label')} className="hidden lg:block">
          <ul className="flex items-center gap-1">
            {NAV_LINKS.map((l) => (
              <li key={l.id}>
                <a href={`#${l.id}`} className={cn(buttonVariants({ variant: 'ghost', size: 'md' }), 'font-medium text-muted hover:text-fg')}>
                  {t(l.label)}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex shrink-0 items-center gap-1">
          <LanguageSwitch />
          <ThemeSwitch />
          {!dashboard && (
            <Link to="/login" className={cn(buttonVariants({ variant: 'ghost', size: 'md' }), 'hidden lg:inline-flex')}>
              {t('landing.nav.signIn')}
            </Link>
          )}
          <CtaLink size="md" className="ms-1 hidden sm:inline-flex" />
          <MobileMenu />
        </div>
      </div>
    </header>
  );
}
