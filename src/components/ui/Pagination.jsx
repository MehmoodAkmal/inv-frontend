import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Standardized responsive pagination control.
 *
 * @param {Object} props
 * @param {Object} props.pagination - { page, limit, total, totalPages, hasNextPage, hasPrevPage }
 * @param {Function} props.onPageChange - Callback invoked with next page number
 * @param {string} [props.className] - Optional container class
 */
export default function Pagination({ pagination, onPageChange, className = '' }) {
  const { t } = useTranslation();
  const { page = 1, totalPages = 1, total = 0, limit = 20 } = pagination || {};

  const startIdx = Math.min((page - 1) * limit + 1, total);
  const endIdx = Math.min(page * limit, total);

  // Generate numeric page pills with ellipsis window
  const pageNumbers = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }

    const pages = [];
    pages.push(1);

    const start = Math.max(2, page - 1);
    const end = Math.min(totalPages - 1, page + 1);

    if (start > 2) {
      pages.push('...');
    }

    for (let i = start; i <= end; i++) {
      pages.push(i);
    }

    if (end < totalPages - 1) {
      pages.push('...');
    }

    pages.push(totalPages);
    return pages;
  }, [page, totalPages]);

  // Hooks above must run on every render, so the early return comes after them
  if (!pagination || (pagination.totalPages <= 1 && pagination.total <= (pagination.limit || 20))) {
    return null;
  }

  return (
    <div
      className={`flex flex-col sm:flex-row items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-xs text-neutral-600 dark:text-neutral-400 select-none ${className}`}
    >
      {/* Result range counter */}
      <div>
        <span>
          <bdi dir="ltr" className="font-semibold text-neutral-800 dark:text-neutral-200">
            {t('common.showing', { from: startIdx, to: endIdx, total })}
          </bdi>
        </span>
      </div>

      {/* Navigation Buttons */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-700/60 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          aria-label={t('common.prevPage')}
        >
          <svg className="w-3.5 h-3.5 rtl:-scale-x-100" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          <span className="hidden sm:inline">{t('common.prev')}</span>
        </button>

        {/* Numeric page pills */}
        <div className="hidden sm:flex items-center gap-1">
          {pageNumbers.map((p, idx) => {
            if (p === '...') {
              return (
                <span key={`dots-${idx}`} className="px-1.5 text-neutral-400 dark:text-neutral-600">
                  …
                </span>
              );
            }

            const isActive = p === page;
            return (
              <button
                key={p}
                type="button"
                onClick={() => onPageChange(p)}
                className={`min-w-[2rem] h-7 px-2 rounded-md text-xs font-medium transition-colors ${
                  isActive
                    ? 'bg-brand-accent text-brand-900 font-bold shadow-sm'
                    : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                }`}
                aria-current={isActive ? 'page' : undefined}
              >
                {p}
              </button>
            );
          })}
        </div>

        {/* Mobile current page indicator */}
        <span className="sm:hidden font-medium text-neutral-800 dark:text-neutral-200 px-2">
          <bdi dir="ltr">{page} / {totalPages}</bdi>
        </span>

        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-700/60 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          aria-label={t('common.nextPage')}
        >
          <span className="hidden sm:inline">{t('common.next')}</span>
          <svg className="w-3.5 h-3.5 rtl:-scale-x-100" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </div>
    </div>
  );
}
