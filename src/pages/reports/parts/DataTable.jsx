import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../../../design-system';
import { sortRows } from '../reportUtils';

function SortButton({ col, sort, onSort }) {
  const active = sort?.key === col.key;
  return (
    <button
      type="button"
      onClick={() => onSort(col.key)}
      className={cn(
        'inline-flex min-h-touch items-center gap-1 rounded uppercase tracking-wide hover:text-fg',
        active && 'text-fg',
        focusRing
      )}
    >
      {col.label}
      <span aria-hidden="true" className={cn('text-[10px]', !active && 'opacity-30')}>
        {active && sort.dir === 'asc' ? '▲' : '▼'}
      </span>
    </button>
  );
}

/**
 * Sortable table that turns into one card per row on phones.
 * columns: [{ key, label, render(row), sort?(row), align?: 'end', card?: false }]
 * The first column is the row's name (card title). rowHref(row) makes rows open a page.
 * limit: show only the first rows after sorting.
 */
export default function DataTable({ columns, rows, rowKey, rowHref, defaultSort, footer, label, limit, className }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [sort, setSort] = useState(defaultSort ?? null);
  const sortCol = columns.find((c) => c.key === sort?.key && c.sort);
  const sorted = sortCol ? sortRows(rows, sortCol.sort, sort.dir) : rows;
  const shown = limit ? sorted.slice(0, limit) : sorted;
  const [first, ...rest] = columns;

  const onSort = (key) =>
    setSort((s) => (s?.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }));

  const nameCell = (row) => {
    const content = first.render(row);
    const href = rowHref?.(row);
    return href ? (
      <Link to={href} className={cn('inline-flex min-h-touch items-center rounded font-semibold text-fg hover:text-primary', focusRing)}>
        {content}
      </Link>
    ) : (
      content
    );
  };

  return (
    <div className={className}>
      {/* Tablet and desktop */}
      {/* relative: keeps absolutely placed content (e.g. sr-only labels) inside the scroll box */}
      <div className="relative hidden overflow-x-auto rounded-lg border border-border bg-surface-raised md:block">
        <table className="w-full text-body-sm">
          {label && <caption className="sr-only">{label}</caption>}
          <thead className="border-b border-border bg-surface text-caption font-semibold text-muted">
            <tr>
              {columns.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={sort?.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                  className={cn('whitespace-nowrap px-4 py-1', c.align === 'end' ? 'text-end' : 'text-start')}
                >
                  {c.sort ? (
                    <SortButton col={c} sort={sort} onSort={onSort} />
                  ) : (
                    <span className="uppercase tracking-wide">{c.label}</span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {shown.map((row) => {
              const href = rowHref?.(row);
              return (
                <tr
                  key={rowKey(row)}
                  className={cn(href && 'cursor-pointer hover:bg-surface')}
                  onClick={href ? () => navigate(href) : undefined}
                >
                  {columns.map((c, i) => (
                    <td key={c.key} className={cn('px-4 py-2', c.align === 'end' && 'text-end', i === 0 && 'min-w-[11rem]')}>
                      {i === 0 ? nameCell(row) : c.render(row)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          {footer && (
            <tfoot className="border-t-2 border-border font-semibold">
              <tr>
                {columns.map((c, i) => (
                  <td key={c.key} className={cn('px-4 py-2', c.align === 'end' && 'text-end')}>
                    {i === 0 ? t('reports.total') : footer[c.key]}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Phone: a card per row */}
      <ul className="space-y-2 md:hidden" aria-label={label}>
        {shown.map((row) => (
          <li key={rowKey(row)} className="rounded-lg border border-border bg-surface-raised p-3">
            <div className="text-body-sm">{nameCell(row)}</div>
            <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-body-sm">
              {rest
                .filter((c) => c.card !== false)
                .map((c) => (
                  <div key={c.key} className="min-w-0">
                    <dt className="text-caption text-muted">{c.label}</dt>
                    <dd className="min-w-0 text-fg">{c.render(row)}</dd>
                  </div>
                ))}
            </dl>
          </li>
        ))}
        {footer && (
          <li className="rounded-lg border-2 border-border bg-surface p-3">
            <p className="text-body-sm font-semibold text-fg">{t('reports.total')}</p>
            <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-body-sm">
              {rest
                .filter((c) => c.card !== false && footer[c.key] !== undefined)
                .map((c) => (
                  <div key={c.key}>
                    <dt className="text-caption text-muted">{c.label}</dt>
                    <dd className="font-semibold text-fg">{footer[c.key]}</dd>
                  </div>
                ))}
            </dl>
          </li>
        )}
      </ul>
    </div>
  );
}
