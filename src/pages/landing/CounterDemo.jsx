import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../design-system';
import Section from './Section';
import { useInView } from './useInView';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';

// Demo amounts (made up, for the picture only).
const LINES = [
  { id: 'line1', amount: 240 },
  { id: 'line2', amount: 560 },
  { id: 'line3', amount: 400 },
];

// Stage 0 is the empty cart. 1 to 3 add a line each, then the pill goes
// offline (4), waiting (5) and sent (6). After that nothing moves again.
export const FINAL_STAGE = 6;
const STEPS_MS = [0, 500, 1000, 2000, 3200, 4600]; // when stage 1..6 begins

const fmt = (n) => n.toLocaleString('en-US');

function Amount({ value, className, ...rest }) {
  // "Rs" and the number sit in separate boxes, always left to right.
  return (
    <span className={cn('money inline-flex gap-1 tabular-nums', className)} dir="ltr" {...rest}>
      <span>Rs</span>
      <span>{fmt(value)}</span>
    </span>
  );
}

/**
 * A small moving picture of the Counter: three items go in the cart, the
 * internet drops, the sale is saved on the device and then sent. It plays once
 * when it comes into view and stops on the last picture. It is decoration only
 * (hidden from screen readers, who get one sentence), and with reduced motion
 * it shows the last picture straight away.
 */
export default function CounterDemo() {
  const { t } = useTranslation();
  const reduced = usePrefersReducedMotion();
  const ref = useRef(null);
  const seen = useInView(ref);
  const [played, setStage] = useState(0);
  // With reduced motion there is nothing to play: show the last picture.
  const stage = reduced ? FINAL_STAGE : played;

  useEffect(() => {
    if (reduced || !seen) return undefined;
    const timers = STEPS_MS.map((ms, i) => setTimeout(() => setStage(i + 1), ms));
    return () => timers.forEach(clearTimeout);
  }, [seen, reduced]);

  const shown = LINES.filter((_, i) => stage > i);
  const total = shown.reduce((sum, l) => sum + l.amount, 0);
  const pill =
    stage >= 6 ? 'sent' : stage === 5 ? 'waiting' : stage === 4 ? 'offline' : 'online';
  const tone = {
    online: 'bg-success/10 text-success',
    offline: 'bg-warning/15 text-warning',
    waiting: 'bg-warning/15 text-warning',
    sent: 'bg-success/10 text-success',
  }[pill];

  return (
    <Section id="demo" eyebrow={t('landing.demo.eyebrow')} title={t('landing.demo.title')} sub={t('landing.demo.sub')}>
      <p className="sr-only">{t('landing.demo.sr')}</p>
      <div
        ref={ref}
        aria-hidden="true"
        data-testid="counter-demo"
        data-stage={stage}
        className="mx-auto w-full max-w-xl"
      >
        <ol className="mb-6 grid grid-cols-3 gap-2">
          {[0, 1, 2].map((n) => {
            const active = (stage < 4 ? 0 : stage < 6 ? 1 : 2) >= n;
            return (
              <li key={n} className="flex flex-col gap-2">
                <span
                  className={cn(
                    'h-1 rounded-full transition-colors duration-500 motion-reduce:transition-none',
                    active ? 'bg-primary' : 'bg-border'
                  )}
                />
                <span className={cn('text-caption font-semibold', active ? 'text-fg' : 'text-muted')}>
                  {t(`landing.demo.${['online', 'offline', 'sent'][n]}`)}
                </span>
              </li>
            );
          })}
        </ol>
        <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
          <span className="text-title font-bold text-fg">{t('landing.demo.cart')}</span>
          <span
            data-testid="demo-pill"
            className={cn('rounded-full px-3 py-1 text-caption font-semibold transition-colors duration-300 motion-reduce:transition-none', tone)}
          >
            {t(`landing.demo.${pill}`)}
          </span>
        </div>
        <ul className="flex flex-col">
          {LINES.map((l, i) => (
            <li
              key={l.id}
              className={cn(
                'flex min-h-[3.25rem] items-center justify-between gap-3 border-b border-border text-body text-fg',
                'transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none',
                stage > i ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0'
              )}
            >
              <span className="ds-name">{t(`landing.demo.${l.id}`)}</span>
              <Amount value={l.amount} />
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-between pt-4 text-title font-bold text-fg">
          <span>{t('landing.demo.total')}</span>
          <Amount value={total} data-testid="demo-total" />
        </div>
      </div>
    </Section>
  );
}
