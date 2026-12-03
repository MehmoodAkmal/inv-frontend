import { useTranslation } from 'react-i18next';
import { Button } from '../../../design-system';

/** Previous / next page buttons for paginated lists. */
export default function Pager({ pagination, page, onPage }) {
  const { t } = useTranslation();
  if (!pagination || (pagination.totalPages ?? 1) <= 1) return null;
  return (
    <nav aria-label={t('stock.pager.label')} className="mt-4 flex items-center justify-between gap-2">
      <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        {t('stock.pager.previous')}
      </Button>
      <span className="text-body-sm text-muted">
        {t('stock.pager.pageOf', { page, total: pagination.totalPages })}
      </span>
      <Button variant="secondary" size="sm" disabled={page >= pagination.totalPages} onClick={() => onPage(page + 1)}>
        {t('stock.pager.next')}
      </Button>
    </nav>
  );
}
