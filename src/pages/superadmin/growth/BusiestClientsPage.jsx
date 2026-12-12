import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '../../../design-system';
import DataTable from '../../reports/parts/DataTable';
import QuickFilter from '../../stock/parts/QuickFilter';
import ListState from '../parts/ListState';
import PrivacyNote from '../parts/PrivacyNote';
import { useClientFilters } from '../parts/useClientFilters';
import { busiestQuery } from '../platformQueries';
import { sharePct } from './growthUtils';

const SCHEMA = { days: ['30', '7', '90'] };
const DAY_OPTIONS = ['7', '30', '90'];

const fmt = (n) => Number(n ?? 0).toLocaleString('en-US');

function ShareBar({ pct, label }) {
  return (
    <span className="flex items-center justify-end gap-2">
      <span
        className="h-2 w-24 overflow-hidden rounded-full bg-fg/10"
        role="img"
        aria-label={label}
      >
        <span className="block h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </span>
      <span className="money w-10 text-end text-caption text-muted" aria-hidden="true">
        {pct}%
      </span>
    </span>
  );
}

/**
 * Super Admin → Busiest clients: the top 10 by number of sales. Counts only:
 * sales amounts stay private to each client.
 */
export default function BusiestClientsPage() {
  const { t } = useTranslation();
  const f = useClientFilters(SCHEMA);
  const days = Number(f.filters.days);
  const q = useQuery(busiestQuery(days));
  const rows = (q.data ?? []).map((r, i) => ({ ...r, rank: i + 1 }));
  const totalSales = rows.reduce((sum, r) => sum + r.saleCount, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('platform.busiest.title')}
        description={t('platform.busiest.description')}
        period={
          <QuickFilter
            label={t('platform.common.periodLabel')}
            value={f.filters.days}
            onChange={(v) => f.setFilter('days', v)}
            options={DAY_OPTIONS.map((d) => ({
              value: d,
              label: t('platform.common.lastDays', { count: Number(d) }),
            }))}
          />
        }
        className="pb-0"
      />
      <PrivacyNote />

      <ListState
        query={q}
        isEmpty={rows.length === 0}
        emptyTitle={t('platform.busiest.emptyTitle')}
        emptyMessage={t('platform.busiest.empty')}
        rows={6}
      >
        <DataTable
          label={t('platform.busiest.listLabel')}
          columns={[
            {
              key: 'client',
              label: t('platform.busiest.columns.client'),
              render: (r) => (
                <span className="flex items-center gap-3">
                  <span
                    className="money flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-caption font-bold text-primary"
                  >
                    {r.rank}
                  </span>
                  <span className="truncate font-semibold text-fg">
                    {r.organizationName || t('platform.common.unnamed')}
                  </span>
                </span>
              ),
            },
            {
              key: 'sales',
              label: t('platform.busiest.columns.sales'),
              align: 'end',
              render: (r) => <span className="money font-semibold">{fmt(r.saleCount)}</span>,
            },
            {
              key: 'share',
              label: t('platform.busiest.columns.share'),
              align: 'end',
              render: (r) => {
                const pct = sharePct(r.saleCount, totalSales);
                return <ShareBar pct={pct} label={t('platform.busiest.shareOf', { pct })} />;
              },
            },
          ]}
          rows={rows}
          rowKey={(r) => r.organizationId ?? `rank-${r.rank}`}
          className={q.isPlaceholderData ? 'opacity-60' : undefined}
        />
      </ListState>
    </div>
  );
}
