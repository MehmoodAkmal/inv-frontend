import { useTranslation } from 'react-i18next';
import Section from './Section';

/*
 * Testimonials: switched OFF on purpose.
 *
 * The old website showed invented quotes from invented customers. Until real
 * shop owners agree to be quoted, this component renders nothing.
 * To turn it on, add real quotes below (with the person's permission), e.g.
 *   { id: 'a1', quote: '…', name: 'Full name', shop: 'Shop name, City' }
 * and add Urdu/English section text under landing.testimonials in the i18n files.
 */
const QUOTES = [];

export default function Testimonials() {
  const { t } = useTranslation();
  if (QUOTES.length === 0) return null;
  return (
    <Section id="testimonials" title={t('landing.testimonials.title', 'What shop owners say')}>
      <ul className="grid gap-6 md:grid-cols-3">
        {QUOTES.map((q) => (
          <li key={q.id}>
            <figure className="h-full rounded-lg border border-border bg-surface-raised p-6 shadow-sm">
              <blockquote className="text-body text-fg">{q.quote}</blockquote>
              <figcaption className="mt-4 text-body-sm text-muted">
                <span className="font-semibold text-fg">{q.name}</span>, {q.shop}
              </figcaption>
            </figure>
          </li>
        ))}
      </ul>
    </Section>
  );
}
