import { useTranslation } from 'react-i18next';
import { buttonVariants, cn } from '../../design-system';
import CtaLink from './CtaLink';
import Screenshot from './Screenshot';
import { BrowserFrame } from './ScreenFrame';
import { CONTAINER } from './Section';

/** Headline, two calls to action and the real Owner Home screen. */
export default function Hero() {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="hero-title" className="border-b border-border bg-gradient-to-b from-primary/5 to-surface">
      <div className={cn(CONTAINER, 'pb-16 pt-12 text-center sm:pt-16 lg:pb-24 lg:pt-20')}>
        <p className="mx-auto max-w-xl text-body-sm font-semibold text-primary">{t('landing.hero.eyebrow')}</p>
        <h1 id="hero-title" className="mx-auto mt-3 max-w-3xl text-display font-bold tracking-tight text-fg">
          {t('landing.hero.title')}
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-body text-muted">{t('landing.hero.sub')}</p>
        <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
          <CtaLink label={t('landing.hero.primary')} />
          <a href="#features" className={buttonVariants({ variant: 'secondary', size: 'lg' })}>
            {t('landing.hero.secondary')}
          </a>
        </div>
        <p className="mt-4 text-caption text-muted">{t('landing.hero.note')}</p>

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
