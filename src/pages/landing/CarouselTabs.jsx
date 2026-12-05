import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../../design-system';
import LandingIcon from './LandingIcon';

/** Large screens: a row of named buttons to jump straight to a feature. */
export default function CarouselTabs({ slides, index, onPick }) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={t('landing.carousel.pick')} className="mb-10 hidden flex-wrap justify-center gap-2 lg:flex">
      {slides.map((s, i) => {
        const active = i === index;
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => onPick(i)}
            aria-controls={`feature-slide-${s.id}`}
            aria-pressed={active}
            className={cn(
              'inline-flex min-h-touch items-center gap-2 rounded-full border px-4 text-body-sm font-semibold transition-colors',
              focusRing,
              active
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-surface-raised text-fg hover:bg-fg/5'
            )}
          >
            <LandingIcon name={s.icon} className="h-4 w-4" />
            {t(`landing.carousel.slides.${s.id}.tab`)}
          </button>
        );
      })}
    </div>
  );
}
