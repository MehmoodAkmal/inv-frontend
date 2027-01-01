import { useTranslation } from 'react-i18next';
import { Badge, cn } from '../../design-system';
import LandingIcon from './LandingIcon';
import Screenshot from './Screenshot';
import { BrowserFrame, PhoneFrame } from './ScreenFrame';

/** One job: icon, name, one line promise, its points and a few screenshots. */
export default function FeatureGroup({ group, big = false }) {
  const { t } = useTranslation();
  const k = (name) => t(`landing.groups.${group.id}.${name}`);
  const titleId = `feat-${group.id}-title`;

  const points = (
    <ul className="mt-5 flex flex-col gap-3">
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
        sizes={phone ? '160px' : big ? '(min-width: 1024px) 460px, calc(100vw - 3rem)' : '(min-width: 1024px) 340px, calc(100vw - 3rem)'}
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

  return (
    <section
      id={`feat-${group.id}`}
      aria-labelledby={titleId}
      className={cn(
        'lift scroll-mt-20 w-full rounded-xl border border-border bg-surface-raised shadow-sm',
        big ? 'p-6 lg:p-8' : 'flex flex-col p-5'
      )}
    >
      <div className={cn(big && 'grid items-center gap-8 lg:grid-cols-12 lg:gap-10')}>
        <div className={cn(big && 'lg:col-span-5')}>
          <div className="flex items-center gap-3">
            <span
              className={cn(
                'flex shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary',
                big ? 'h-12 w-12' : 'h-10 w-10'
              )}
            >
              <LandingIcon name={group.icon} className={big ? 'h-6 w-6' : 'h-5 w-5'} />
            </span>
            <div className="min-w-0">
              <h3 id={titleId} className={cn('font-bold tracking-tight text-fg', big ? 'text-title' : 'text-body')}>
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
          <p className={cn('mt-3 font-semibold text-fg', big ? 'text-body' : 'text-body-sm')}>{k('promise')}</p>
          {points}
        </div>
        {big && shots.length > 0 && (
          <div className="flex flex-col items-center gap-4 sm:flex-row lg:col-span-7">{shots}</div>
        )}
      </div>
      {!big && shots.length > 0 && <div className="flex flex-col gap-3 pt-5">{shots}</div>}
    </section>
  );
}
