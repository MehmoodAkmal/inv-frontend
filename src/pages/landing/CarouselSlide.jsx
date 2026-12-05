import { useTranslation } from 'react-i18next';
import { Badge, cn } from '../../design-system';
import LandingIcon from './LandingIcon';
import Screenshot from './Screenshot';
import { BrowserFrame, PhoneFrame } from './ScreenFrame';
import { BULLETS } from './data/slides';

/** One feature: framed screenshot, title, short description and bullets. */
export default function CarouselSlide({ slide, position, total, active }) {
  const { t } = useTranslation();
  const k = (name) => t(`landing.carousel.slides.${slide.id}.${name}`);
  const phone = slide.kind === 'phone';
  const shot = (
    <Screenshot
      name={slide.image}
      kind={phone ? 'phone' : 'desktop'}
      alt={k('alt')}
      sizes={phone ? '240px' : '(min-width: 1024px) 640px, calc(100vw - 2rem)'}
    />
  );

  return (
    <div
      id={`feature-slide-${slide.id}`}
      role="group"
      aria-roledescription="slide"
      aria-label={t('landing.carousel.slideOf', { n: position, total })}
      hidden={!active}
      className={cn(
        'ds-motion items-center gap-8 lg:grid-cols-12 lg:gap-12',
        // `hidden` alone would lose to `grid`, so switch the display class too.
        active ? 'grid animate-[ds-fade-in_200ms_ease-out]' : 'hidden'
      )}
    >
      <div className={cn('lg:col-span-7', phone && 'flex justify-center')}>
        {phone ? <PhoneFrame>{shot}</PhoneFrame> : <BrowserFrame label={k('tab')}>{shot}</BrowserFrame>}
      </div>
      <div className="lg:col-span-5">
        <Badge variant="primary" className="gap-1.5">
          <LandingIcon name={slide.icon} className="h-3.5 w-3.5" />
          {k('tab')}
        </Badge>
        <h3 className="mt-3 text-title font-bold tracking-tight text-fg">{k('title')}</h3>
        <p className="mt-3 text-body text-muted">{k('desc')}</p>
        <ul className="mt-5 flex flex-col gap-3">
          {BULLETS.map((b) => (
            <li key={b} className="flex items-start gap-3 text-body-sm text-fg">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-success/10 text-success">
                <LandingIcon name="check" className="h-3.5 w-3.5" strokeWidth={2.5} />
              </span>
              {k(b)}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
