import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { buttonVariants, cn, focusRing } from '../../design-system';
import ContactCta from './ContactCta';
import CtaLink from './CtaLink';
import Screenshot from './Screenshot';
import { BrowserFrame } from './ScreenFrame';
import { CONTAINER } from './Section';
import { useContactAvailable } from './useContactAvailable';
import { useDashboardLink } from './useDashboardLink';

/**
 * Headline, calls to action and the real Owner Home screen. Signed-in people
 * get "Go to dashboard"; visitors get the demo button when there is a number,
 * else "See the features" and a line saying who sets up accounts.
 */
export default function Hero() {
  const { t } = useTranslation();
  const signedIn = Boolean(useDashboardLink());
  const contact = useContactAvailable();
  return (
    <section aria-labelledby="hero-title" className="border-b border-border bg-gradient-to-b from-primary/5 to-surface">
      <div className={cn(CONTAINER, 'pb-16 pt-12 text-center sm:pt-16 lg:pb-24 lg:pt-20')}>
        <p className="mx-auto max-w-xl text-body-sm font-semibold text-primary">{t('landing.hero.eyebrow')}</p>
        <h1 id="hero-title" className="mx-auto mt-3 max-w-3xl text-display font-bold tracking-tight text-fg">
          {t('landing.hero.title')}
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-body text-muted">{t('landing.hero.sub')}</p>
        <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
          {signedIn && <CtaLink />}
          <ContactCta label="demo" />
          <a href="#features" className={buttonVariants({ variant: signedIn || contact ? 'secondary' : 'primary', size: 'lg' })}>
            {t('landing.hero.secondary')}
          </a>
        </div>
        {!signedIn && !contact && (
          <p className="mt-4 text-body-sm font-medium text-fg">{t('landing.hero.setupNote')}</p>
        )}
        <p className="mt-4 text-caption text-muted">{t('landing.hero.note')}</p>
        {/* Phones have no sign in button in the header. */}
        {!signedIn && (
          <p className="mt-2 text-body-sm text-muted">
            {t('landing.contact.haveAccount')}{' '}
            <Link to="/login" className={cn('inline-flex min-h-touch items-center rounded-md font-semibold text-primary underline', focusRing)}>
              {t('landing.nav.signIn')}
            </Link>
          </p>
        )}

        <BrowserFrame label={t('landing.hero.frameLabel')} className="mx-auto mt-12 max-w-5xl text-start">
          <Screenshot
            name="owner-home"
            alt={t('landing.hero.alt')}
            priority
            sizes="(min-width: 1024px) 1024px, calc(100vw - 2rem)"
          />
        </BrowserFrame>
      </div>
    </section>
  );
}
