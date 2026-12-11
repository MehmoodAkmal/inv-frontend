import { useTranslation } from 'react-i18next';
import CtaLink from './CtaLink';
import { CONTAINER } from './Section';

/** Closing band, in the same deep indigo as Owner Home's "Today's till". */
export default function FinalCta() {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="final-cta-title" className="bg-surface py-16 lg:py-24">
      <div className={CONTAINER}>
        <div className="rounded-xl bg-hero px-6 py-12 text-center shadow-card-lg sm:px-12">
          <h2 id="final-cta-title" className="text-title font-bold tracking-tight text-hero-fg sm:text-display">
            {t('landing.cta.title')}
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-body text-hero-muted">{t('landing.cta.sub')}</p>
          <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
            <CtaLink />
          </div>
        </div>
      </div>
    </section>
  );
}
