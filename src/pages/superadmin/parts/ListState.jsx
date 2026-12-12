import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../../design-system';
import ListSkeleton from '../../stock/parts/ListSkeleton';

/**
 * Loading, error, "nothing matches" and "nothing yet" states for a Super Admin
 * list; renders children when there is something to show.
 * query: a TanStack Query result. isEmpty: no rows. hasFilters + onClearFilters:
 * offer "Clear filters" instead of the first-time empty message.
 */
export default function ListState({
  query,
  isEmpty,
  hasFilters = false,
  onClearFilters,
  emptyTitle,
  emptyMessage,
  emptyAction,
  rows = 5,
  rowClassName = 'h-14',
  children,
}) {
  const { t } = useTranslation();
  if (query.isLoading) return <ListSkeleton rows={rows} className={rowClassName} />;
  if (query.isError && !query.data) {
    return (
      <EmptyState
        title={t('platform.common.loadErrorTitle')}
        message={t('platform.common.loadError')}
        action={{ label: t('platform.common.retry'), onClick: () => query.refetch() }}
      />
    );
  }
  if (isEmpty && hasFilters) {
    return (
      <EmptyState
        title={t('platform.common.noMatchTitle')}
        message={t('platform.common.noMatch')}
        action={onClearFilters ? { label: t('platform.common.clearFilters'), onClick: onClearFilters } : null}
      />
    );
  }
  if (isEmpty) return <EmptyState title={emptyTitle} message={emptyMessage} action={emptyAction} />;
  return children;
}
