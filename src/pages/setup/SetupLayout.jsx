import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { buttonVariants } from '../../design-system';
import DirectionProvider from '../../i18n/DirectionProvider';
import LanguageSwitch from '../../navigation/LanguageSwitch';
import ThemeSwitch from '../../navigation/ThemeSwitch';
import NavIcon from '../../navigation/navIcons';
import { LogoMark } from '../../design-system/Logo';

/** Full-screen frame for the setup wizard: no side menu, just "Save and exit". */
export default function SetupLayout({ children }) {
  const { t } = useTranslation();
  return (
    <DirectionProvider>
      <div className="min-h-screen bg-surface font-sans text-fg antialiased">
        <a
          href="#setup-main"
          className="sr-only z-[60] rounded-md bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:start-2 focus:top-2"
        >
          {t('app.skipToContent')}
        </a>
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-2 border-b border-border bg-surface-raised px-3 sm:px-4 lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary" aria-hidden="true">
              <LogoMark tone="white" className="h-7 w-7" />
            </span>
            <p className="hidden truncate text-body font-bold text-fg sm:block">{t('setup.title')}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <LanguageSwitch />
            <ThemeSwitch />
            <Link to="/dashboard" className={buttonVariants({ variant: 'secondary', size: 'md' })}>
              {t('setup.saveAndExit')}
            </Link>
          </div>
        </header>
        <main id="setup-main" tabIndex={-1} className="mx-auto w-full max-w-6xl px-4 py-6 focus:outline-none lg:px-6 lg:py-8">
          {children}
        </main>
      </div>
    </DirectionProvider>
  );
}
