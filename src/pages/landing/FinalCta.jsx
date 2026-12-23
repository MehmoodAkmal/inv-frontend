import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { buttonVariants, cn, focusRing } from '../../design-system';
import ContactCta from './ContactCta';
import { CONTAINER } from './Section';
import { useContactAvailable } from './useContactAvailable';
import { useDashboardLink } from './useDashboardLink';

/**
 * Closing band, in the same deep indigo as Owner Home's "Today's till".
 * With a support number: WhatsApp first and a small sign in line; without one:
 * a sign in button. Signed-in people get neither.
 */
export default function FinalCta() {
  const { t } = useTranslation();
  const signedIn = Boolean(useDashboardLink());
  const contact = useContactAvailable();
  return (
    <section aria-labelledby="final-cta-title" className="bg-surface py-16 lg:py-24">
      <div className={CONTAINER}>
        <div className="rounded-xl bg-hero px-6 py-12 text-center shadow-card-lg sm:px-12">
          <h2 id="final-cta-title" className="text-title font-bold tracking-tight text-hero-fg sm:text-display">
            {t('landing.cta.title')}
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-body text-hero-muted">{t('landing.cta.sub')}</p>
          {contact && (
            <>
              <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
                <ContactCta variant="secondary" />
              </div>
              <p className="mt-4 text-body-sm text-hero-muted">
                {t('landing.contact.haveAccount')}{' '}
                <Link to="/login" className={cn('inline-flex min-h-touch items-center rounded-md font-semibold text-hero-fg underline', focusRing)}>
                  {t('landing.nav.signIn')}
                </Link>
              </p>
            </>
          )}
          {!contact && !signedIn && (
            <div className="mt-8 flex justify-center">
              <Link to="/login" className={buttonVariants({ variant: 'secondary', size: 'lg' })}>
                {t('landing.nav.signIn')}
              </Link>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
