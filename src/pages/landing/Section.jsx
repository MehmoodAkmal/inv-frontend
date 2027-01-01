import { cn } from '../../design-system';
import Reveal from './Reveal';

/** Page width and side padding shared by every section of the website. */
export const CONTAINER = 'mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8';

/**
 * A website section with an optional eyebrow, an h2 title and a short intro.
 * `raised` gives it the card colour, to separate it from its neighbours.
 */
export default function Section({ id, eyebrow, title, sub, raised = false, className, children }) {
  const titleId = `${id}-title`;
  return (
    <section
      id={id}
      aria-labelledby={titleId}
      className={cn(
        'scroll-mt-16 py-16 lg:py-24',
        raised ? 'border-y border-border bg-surface-raised' : 'bg-surface',
        className
      )}
    >
      <div className={CONTAINER}>
        <Reveal className="mx-auto max-w-2xl text-center">
          {eyebrow && <p className="text-body-sm font-semibold text-primary">{eyebrow}</p>}
          <h2 id={titleId} className="mt-2 text-title font-bold tracking-tight text-fg sm:text-display">
            {title}
          </h2>
          {sub && <p className="mt-3 text-body text-muted">{sub}</p>}
        </Reveal>
        <div className="mt-10 lg:mt-12">{children}</div>
      </div>
    </section>
  );
}
