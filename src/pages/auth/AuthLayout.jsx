import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Logo, cn, focusRing } from '../../design-system';
import DirectionProvider from '../../i18n/DirectionProvider';
import LanguageSwitch from '../../navigation/LanguageSwitch';
import ThemeSwitch from '../../navigation/ThemeSwitch';
import LandingIcon from '../landing/LandingIcon';
import Screenshot from '../landing/Screenshot';
import { BrowserFrame } from '../landing/ScreenFrame';
import '../landing/site.css';
import UpdateBanner from '../../pwa/UpdateBanner';

const POINTS = ['p1', 'p2', 'p3', 'p4'];

/**
 * Sign in / sign up frame: on large screens a product panel (real Owner Home
 * screen and a short feature list) beside the form; on phones just the form.
 */
export default function AuthLayout({ children }) {
  const { t } = useTranslation();
  return (
    <DirectionProvider>
      <div className="ds-site min-h-screen bg-surface font-sans text-fg antialiased lg:grid lg:grid-cols-2">
        <aside className="hidden flex-col gap-10 border-e border-border bg-gradient-to-b from-primary/5 to-surface p-10 lg:flex xl:p-14">
          <Link to="/" aria-label={t('landing.nav.home')} className={cn('self-start rounded-md', focusRing)}>
            <Logo showTagline />
          </Link>
          <div className="my-auto">
            <h2 className="text-display font-bold tracking-tight text-fg">{t('auth.side.title')}</h2>
            <p className="mt-2 text-body text-muted">{t('auth.side.sub')}</p>
            <BrowserFrame className="mt-8">
              <Screenshot name="owner-home" alt={t('auth.side.alt')} sizes="(min-width: 1280px) 640px, 45vw" />
            </BrowserFrame>
            <ul className="mt-8 grid gap-3 xl:grid-cols-2">
              {POINTS.map((p) => (
                <li key={p} className="flex items-start gap-2.5 text-body-sm text-fg">
                  <LandingIcon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-success" strokeWidth={2.5} />
                  {t(`auth.side.${p}`)}
                </li>
              ))}
            </ul>
          </div>
          <p className="text-caption text-muted">{t('landing.footer.madeFor')}</p>
        </aside>

        <div className="flex min-h-screen flex-col">
          <UpdateBanner />
          <header className="flex h-16 items-center justify-between gap-2 px-4 sm:px-6">
            <Link to="/" aria-label={t('landing.nav.home')} className={cn('rounded-md lg:hidden', focusRing)}>
              <Logo size="sm" tagClassName="hidden sm:inline-flex" />
            </Link>
            <Link
              to="/"
              className={cn(
                'hidden min-h-touch items-center gap-1.5 rounded-md text-body-sm font-medium text-muted hover:text-fg lg:inline-flex',
                focusRing
              )}
            >
              <LandingIcon name="chevronStart" className="h-4 w-4" />
              {t('auth.backHome')}
            </Link>
            <div className="flex items-center gap-1">
              <LanguageSwitch />
              <ThemeSwitch />
            </div>
          </header>
          <main className="flex flex-1 items-center justify-center px-4 pb-12 pt-4 sm:px-6">
            <div className="w-full max-w-md">{children}</div>
          </main>
        </div>
      </div>
    </DirectionProvider>
  );
}
