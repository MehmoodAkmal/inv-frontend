import { Skeleton } from '../../../design-system';

/** Grey rows while a list loads. */
export default function ListSkeleton({ rows = 5, className = 'h-14' }) {
  return (
    <div className="space-y-2" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className={`${className} w-full`} />
      ))}
    </div>
  );
}
