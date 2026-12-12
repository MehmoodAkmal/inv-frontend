import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Card, CardHeader, PageHeader } from '../../../design-system';
import KpiCard from '../../reports/parts/KpiCard';
import DataTable from '../../reports/parts/DataTable';
import QuickFilter from '../../stock/parts/QuickFilter';
import { formatDay } from '../clients/clientUtils';
import ListState from '../parts/ListState';
import NewClientsChart from '../parts/NewClientsChart';
import { useClientFilters } from '../parts/useClientFilters';
import { signupTrendQuery, statsQuery } from '../platformQueries';
import { formatAverage, trendSummary } from './growthUtils';

const SCHEMA = { days: ['30', '90'] };

const fmt = (n) => Number(n ?? 0).toLocaleString('en-US', { maximumFractionDigits: 1 });

/** Super Admin → New clients: how many clients were added, day by day. */
export default function NewClientsPage() {
  const { t, i18n } = useTranslation();
  const f = useClientFilters(SCHEMA);
  const days = Number(f.filters.days);
  const q = useQuery(signupTrendQuery(days));
  const stats = useQuery(statsQuery());
  const { total, busiest, average, activeDays } = trendSummary(q.data ?? []);
  const loading = q.isLoading;
  const thisMonth = stats.data?.newOrganizationsThisMonth;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('platform.newClients.title')}
        description={t('platform.newClients.description')}
        period={
          <QuickFilter
            label={t('platform.common.periodLabel')}
            value={f.filters.days}
            onChange={(v) => f.setFilter('days', v)}
            options={SCHEMA.days.map((d) => ({
              value: d,
              label: t('platform.common.lastDays', { count: Number(d) }),
            }))}
          />
        }
        className="pb-0"
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label={t('platform.newClients.cards.inPeriod')} value={fmt(total)} loading={loading} />
        <KpiCard
          label={t('platform.newClients.cards.thisMonth')}
          value={typeof thisMonth === 'number' ? fmt(thisMonth) : '—'}
          loading={stats.isLoading}
        />
        <KpiCard
          label={t('platform.newClients.cards.busiestDay')}
          value={busiest ? fmt(busiest.count) : '—'}
          detail={
            busiest
              ? formatDay(busiest.date, i18n.language)
              : t('platform.newClients.cards.noBusiestDay')
          }
          loading={loading}
        />
        <KpiCard label={t('platform.newClients.cards.perDay')} value={formatAverage(average, t)} loading={loading} />
      </div>

      <Card>
        <CardHeader title={t('platform.newClients.chartTitle')} />
        <div className="p-4">
          <ListState query={q} isEmpty={false} rows={1} rowClassName="h-56">
            <NewClientsChart data={q.data ?? []} />
          </ListState>
        </div>
      </Card>

      <section className="space-y-3">
        <h2 className="text-body font-semibold text-fg">{t('platform.newClients.tableTitle')}</h2>
        <ListState
          query={q}
          isEmpty={activeDays.length === 0}
          emptyTitle={t('platform.newClients.emptyTitle')}
          emptyMessage={t('platform.newClients.empty')}
        >
          <DataTable
            label={t('platform.newClients.tableTitle')}
            columns={[
              {
                key: 'date',
                label: t('platform.newClients.columns.date'),
                render: (d) => formatDay(d.date, i18n.language),
              },
              {
                key: 'count',
                label: t('platform.newClients.columns.count'),
                align: 'end',
                render: (d) => <span className="money font-semibold">{fmt(d.count)}</span>,
              },
            ]}
            rows={activeDays}
            rowKey={(d) => d.date}
          />
        </ListState>
      </section>
    </div>
  );
}
