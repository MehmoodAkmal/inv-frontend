import { useTranslation } from 'react-i18next';
import { Button, cn, focusRing } from '../../design-system';
import LandingIcon from './LandingIcon';

/** Previous / next buttons with a labelled dot for every slide between them. */
export default function CarouselControls({ slides, index, onPrev, onNext, onPick }) {
  const { t } = useTranslation();
  const title = (s) => t(`landing.carousel.slides.${s.id}.tab`);
  return (
    <div className="mt-8 flex items-center justify-center gap-2">
      <Button variant="secondary" size="icon" onClick={onPrev} aria-label={t('landing.carousel.prev')}>
        <LandingIcon name="chevronStart" />
      </Button>
      <p className="min-w-0 flex-1 truncate text-center text-body-sm text-muted sm:hidden" aria-hidden="true">
        {t('landing.carousel.slideOf', { n: index + 1, total: slides.length })} · {title(slides[index])}
      </p>
      <div role="group" aria-label={t('landing.carousel.pick')} className="hidden items-center sm:flex">
        {slides.map((s, i) => {
          const active = i === index;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => onPick(i)}
              aria-label={t('landing.carousel.goTo', { title: title(s) })}
              aria-controls={`feature-slide-${s.id}`}
              aria-current={active ? 'true' : undefined}
              title={title(s)}
              className={cn('group flex h-11 w-11 items-center justify-center rounded-full', focusRing)}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'h-2.5 rounded-full transition-all',
                  active ? 'w-6 bg-primary' : 'w-2.5 bg-muted/40 group-hover:bg-muted'
                )}
              />
            </button>
          );
        })}
      </div>
      <Button variant="secondary" size="icon" onClick={onNext} aria-label={t('landing.carousel.next')}>
        <LandingIcon name="chevronEnd" />
      </Button>
    </div>
  );
}
