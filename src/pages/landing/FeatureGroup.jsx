import { useTranslation } from 'react-i18next';
import { Badge, cn } from '../../design-system';
import LandingIcon from './LandingIcon';
import Reveal from './Reveal';
import Screenshot from './Screenshot';
import { BrowserFrame, PhoneFrame } from './ScreenFrame';

/** One job as its own full width section (no card): text on one side, screenshots on the other. */
export default function FeatureGroup({ group, big = false, flip = false }) {
  const { t } = useTranslation();
  const k = (name) => t(`landing.groups.${group.id}.${name}`);
  const titleId = `feat-${group.id}-title`;

  const points = (
    <ul className={cn('mt-5 gap-3', group.shots?.length ? 'flex flex-col' : 'grid sm:grid-cols-2 lg:grid-cols-3')}>
      {group.points.map((icon, i) => (
        <li key={i} className="flex items-start gap-3 text-body-sm text-fg">
          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
            <LandingIcon name={icon} className="h-4 w-4" />
          </span>
          <span className="min-w-0">{k(`p${i + 1}`)}</span>
        </li>
      ))}
    </ul>
  );

  const shots = (group.shots ?? []).map((s) => {
    const phone = s.kind === 'phone';
    const img = (
      <Screenshot
        name={s.name}
        kind={s.kind}
        alt={t(`landing.groups.alts.${s.alt}`)}
        sizes={phone ? '160px' : big ? '(min-width: 1024px) 460px, calc(100vw - 3rem)' : '(min-width: 1024px) 640px, calc(100vw - 3rem)'}
      />
    );
    return phone ? (
      <PhoneFrame key={s.name} className="max-w-[10rem] shrink-0">
        {img}
      </PhoneFrame>
    ) : (
      <BrowserFrame key={s.name} className="w-full min-w-0">
        {img}
      </BrowserFrame>
    );
  });

  const hasShots = shots.length > 0;
  return (
    <section
      id={`feat-${group.id}`}
      aria-labelledby={titleId}
      className="scroll-mt-20 border-t border-border py-12 first:border-t-0 first:pt-0 lg:py-16"
    >
      <div className={cn('grid items-center gap-8 lg:gap-12', hasShots && 'lg:grid-cols-12')}>
        <Reveal from={flip ? 'end' : 'start'} className={cn(hasShots && 'lg:col-span-5', hasShots && flip && 'lg:order-2')}>
          <div className="flex items-center gap-3">
            <span
              className={cn(
                'flex shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary',
                big ? 'h-12 w-12' : 'h-11 w-11'
              )}
            >
              <LandingIcon name={group.icon} className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <h3 id={titleId} className="text-title font-bold tracking-tight text-fg">
                {k('name')}
              </h3>
              {big && (
                <Badge variant="primary" className="mt-1 gap-1.5">
                  <LandingIcon name="wifiOff" className="h-3.5 w-3.5" />
                  {t('landing.groups.offlineBadge')}
                </Badge>
              )}
            </div>
          </div>
          <p className="mt-3 text-body font-semibold text-fg">{k('promise')}</p>
          {points}
        </Reveal>
        {hasShots && (
          <Reveal
            from="zoom"
            index={1}
            className={cn(
              'flex flex-col items-center gap-4 sm:flex-row lg:col-span-7',
              flip && 'lg:order-1'
            )}
          >
            {shots}
          </Reveal>
        )}
      </div>
    </section>
  );
}
