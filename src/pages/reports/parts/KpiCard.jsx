import { Card, Skeleton, cn } from '../../../design-system';
import ChangeText from './ChangeText';

/**
 * One key number: label, value, an optional detail line, and the change
 * against the compare period (green when it moved the good way).
 */
export default function KpiCard({ label, value, detail, pct, goodWhenUp = true, changeLabel, loading, tone, className }) {
  return (
    <Card className={cn('p-4', className)}>
      <p className="text-body-sm font-medium text-muted">{label}</p>
      {loading ? (
        <>
          <Skeleton className="mt-2 h-8 w-32" />
          <Skeleton className="mt-2 h-4 w-24" />
        </>
      ) : (
        <>
          <p className={cn('money mt-1 text-title font-bold', tone === 'danger' ? 'text-danger' : 'text-fg')}>{value}</p>
          {detail && <p className="mt-0.5 text-caption text-muted">{detail}</p>}
          <ChangeText pct={pct} goodWhenUp={goodWhenUp} suffix={changeLabel} className="mt-1" />
        </>
      )}
    </Card>
  );
}
