import { Link } from 'react-router-dom';
import { cn, focusRing } from '../../../design-system';
import KpiCard from '../../reports/parts/KpiCard';

/** A number card; with `to` the whole card opens that (filtered) page. */
export default function StatLinkCard({ to, testId, ...card }) {
  if (!to) {
    return (
      <div data-testid={testId}>
        <KpiCard {...card} className="h-full" />
      </div>
    );
  }
  return (
    <Link
      to={to}
      data-testid={testId}
      className={cn('block rounded-lg transition-shadow hover:shadow-md', focusRing)}
    >
      <KpiCard {...card} className="h-full hover:border-primary/40" />
    </Link>
  );
}
