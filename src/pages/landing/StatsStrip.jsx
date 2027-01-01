import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { CONTAINER } from './Section';
import Reveal from './Reveal';
import { useCountUp } from './useCountUp';
import { useInView } from './useInView';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';

// Plain numbers count up; the paper sizes are text and never move.
const STATS = [
  { id: 'langs', value: 2 },
  { id: 'roles', value: 3 },
  { id: 'paper', text: '58 / 80 mm' },
  { id: 'jobs', value: 6 },
];

function Stat({ stat, index }) {
  const { t } = useTranslation();
  const ref = useRef(null);
  const seen = useInView(ref);
  const reduced = usePrefersReducedMotion();
  const counted = useCountUp(stat.value ?? 0, { start: seen, reduced });
  return (
    <Reveal as="li" index={index} className="text-center">
      <div ref={ref} className="money min-h-[2.5rem] text-title font-bold tabular-nums text-primary sm:text-display">
        {stat.text ? (
          <span dir="ltr" className="inline-block">
            {stat.text}
          </span>
        ) : (
          <>
            {/* The real number is always in the page; the moving one is for the eyes. */}
            <span className="sr-only">{stat.value}</span>
            <span aria-hidden="true">{counted}</span>
          </>
        )}
      </div>
      <p className="mt-1 text-body-sm text-muted">{t(`landing.stats.${stat.id}`)}</p>
    </Reveal>
  );
}

/** Four facts about the product, as a strip under the hero. */
export default function StatsStrip() {
  const { t } = useTranslation();
  return (
    <section aria-label={t('landing.stats.label')} className="border-b border-border bg-surface-raised">
      <div className={`${CONTAINER} py-8`}>
        <ul className="grid grid-cols-2 gap-6 lg:grid-cols-4">
          {STATS.map((s, i) => (
            <Stat key={s.id} stat={s} index={i} />
          ))}
        </ul>
      </div>
    </section>
  );
}
