import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../../design-system';
import FeatureGroup from './FeatureGroup';
import LandingIcon from './LandingIcon';
import Reveal from './Reveal';
import Section from './Section';
import { EXTRAS, GROUPS } from './data/groups';

/**
 * The features, grouped by job and stacked (no tabs): Sell first and big,
 * then the other five in a grid, a row of jump links and a strip of extras.
 */
export default function FeatureGroups() {
  const { t } = useTranslation();
  const [sell, ...others] = GROUPS;
  return (
    <Section id="features" eyebrow={t('landing.groups.eyebrow')} title={t('landing.groups.title')} sub={t('landing.groups.sub')}>
      <nav aria-label={t('landing.groups.jump')} className="-mx-4 mb-8 overflow-x-auto px-4 py-2 sm:mx-0 sm:px-0">
        <ul className="flex w-max gap-2 sm:w-auto sm:flex-wrap sm:justify-center">
          {GROUPS.map((g) => (
            <li key={g.id}>
              <a
                href={`#feat-${g.id}`}
                className={cn(
                  'flex min-h-touch items-center gap-2 whitespace-nowrap rounded-full border border-border bg-surface-raised px-4 text-body-sm font-semibold text-fg hover:bg-surface',
                  focusRing
                )}
              >
                <LandingIcon name={g.icon} className="h-4 w-4 text-primary" />
                {t(`landing.groups.${g.id}.name`)}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="flex flex-col gap-6">
        {/* The first group is never scroll revealed: it is the first thing people read. */}
        <FeatureGroup group={sell} big />
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-6">
          {others.map((g, i) => (
            <Reveal key={g.id} index={i % 3} className={cn('flex', g.span, g.selfStart && 'self-start')}>
              <FeatureGroup group={g} />
            </Reveal>
          ))}
        </div>
      </div>

      <Reveal as="ul" className="mt-8 flex flex-wrap justify-center gap-3">
        {EXTRAS.map((e) => (
          <li
            key={e.id}
            className="flex min-h-touch items-center gap-2 rounded-full border border-border bg-surface-raised px-4 py-2 text-body-sm font-semibold text-fg"
          >
            <LandingIcon name={e.icon} className="h-4 w-4 shrink-0 text-primary" />
            {t(`landing.groups.extras.${e.id}`)}
          </li>
        ))}
      </Reveal>
    </Section>
  );
}
