import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { buttonVariants, cn } from '../../design-system';
import CtaLink from './CtaLink';
import { CONTAINER } from './Section';
import { useDashboardLink } from './useDashboardLink';

/** Closing band, in the same deep indigo as Owner Home's "Today's till". */
export default function FinalCta() {
  const { t } = useTranslation();
  const dashboard = useDashboardLink();
  return (
    <section aria-labelledby="final-cta-title" className="bg-surface py-16 lg:py-24">
      <div className={CONTAINER}>
        <div className="rounded-xl bg-hero px-6 py-12 text-center shadow-card-lg sm:px-12">
          <h2 id="final-cta-title" className="text-title font-bold tracking-tight text-hero-fg sm:text-display">
            {t('landing.cta.title')}
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-body text-hero-muted">{t('landing.cta.sub')}</p>
          <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
            <CtaLink label={t('landing.cta.primary')} />
            {!dashboard && (
              <Link to="/login" className={cn(buttonVariants({ variant: 'secondary', size: 'lg' }))}>
                {t('landing.cta.secondary')}
              </Link>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
