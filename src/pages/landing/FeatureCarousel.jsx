import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { directionFor } from '../../i18n';
import CarouselControls from './CarouselControls';
import CarouselSlide from './CarouselSlide';
import CarouselTabs from './CarouselTabs';
import Section from './Section';
import { useCarousel } from './useCarousel';
import { SLIDES } from './data/slides';

const SWIPE_MIN_PX = 40;

/**
 * The main tour: one slide per feature with a real screenshot.
 * Buttons, dots, tabs (large screens), arrow keys and swipes move between
 * slides; it wraps around at both ends. No autoplay.
 */
export default function FeatureCarousel({ slides = SLIDES, autoplayMs = 0 }) {
  const { t, i18n } = useTranslation();
  const rtl = directionFor(i18n.language) === 'rtl';
  const { index, goTo, next, prev, playing, pauseProps } = useCarousel(slides.length, { autoplayMs });
  const touchX = useRef(null);
  const current = slides[index];

  // "Forward" is to the right in English and to the left in Urdu.
  const onKeyDown = (e) => {
    if (e.target.closest?.('input, textarea, select')) return;
    const keys = {
      ArrowRight: rtl ? prev : next,
      ArrowLeft: rtl ? next : prev,
      Home: () => goTo(0),
      End: () => goTo(slides.length - 1),
    };
    const action = keys[e.key];
    if (!action) return;
    e.preventDefault();
    action();
  };

  const onTouchStart = (e) => {
    touchX.current = e.touches?.[0]?.clientX ?? null;
  };
  const onTouchEnd = (e) => {
    const start = touchX.current;
    touchX.current = null;
    const end = e.changedTouches?.[0]?.clientX;
    if (start == null || end == null || Math.abs(end - start) < SWIPE_MIN_PX) return;
    const swipedLeft = end < start;
    if (swipedLeft !== rtl) next();
    else prev();
  };

  return (
    <Section
      id="features"
      eyebrow={t('landing.carousel.eyebrow')}
      title={t('landing.carousel.title')}
      sub={t('landing.carousel.sub')}
    >
      <div
        role="region"
        aria-roledescription="carousel"
        aria-label={t('landing.carousel.label')}
        onKeyDown={onKeyDown}
        {...pauseProps}
      >
        <CarouselTabs slides={slides} index={index} onPick={goTo} />
        <div onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          {slides.map((s, i) => (
            <CarouselSlide key={s.id} slide={s} position={i + 1} total={slides.length} active={i === index} />
          ))}
        </div>
        <CarouselControls slides={slides} index={index} onPrev={prev} onNext={next} onPick={goTo} />
        <p className="sr-only" aria-live={playing ? 'off' : 'polite'} aria-atomic="true" data-testid="carousel-status">
          {t('landing.carousel.slideOf', { n: index + 1, total: slides.length })}:{' '}
          {t(`landing.carousel.slides.${current.id}.title`)}
        </p>
      </div>
    </Section>
  );
}
