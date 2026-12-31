import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, PageHeader, SearchInput, Select } from '../../../design-system';
import DataTable from '../../reports/parts/DataTable';
import Pager from '../../stock/parts/Pager';
import QuickFilter from '../../stock/parts/QuickFilter';
import ListState from '../parts/ListState';
import { useClientFilters } from '../parts/useClientFilters';
import { clientsQuery } from '../platformQueries';
import ClientDetailHost from './ClientDetailHost';
import LoginDetailsDialog from './LoginDetailsDialog';
import NewClientDialog from './NewClientDialog';
import { clientColumns } from './clientColumns';
import { PLANS, SUBSCRIPTION_STATUSES, SUBSCRIPTION_TYPES } from './clientUtils';
import { useNewClient } from './useNewClient';

export const CLIENTS_PAGE_SIZE = 15;

// Order of the subscription choices: the ones to chase first.
const SUBSCRIPTION_CHOICES = ['expired', 'grace', 'due_soon', 'active', 'no_date', 'unlimited'];

// An old ?billing= link (before subscription types) is not in the schema, so it shows all.
const SCHEMA = {
  status: ['all', 'active', 'suspended'],
  subscription: ['all', ...SUBSCRIPTION_CHOICES.filter((s) => SUBSCRIPTION_STATUSES.includes(s))],
  type: ['all', ...SUBSCRIPTION_TYPES],
  plan: ['all', ...PLANS],
};

/** Super Admin → Clients: every shop using Smart Counter POS, with filters kept in the URL. */
export default function ClientsPage() {
  const { t, i18n } = useTranslation();
  const f = useClientFilters(SCHEMA);
  const newClient = useNewClient();
  const [selected, setSelected] = useState(null);

  const q = useQuery(
    clientsQuery({
      search: f.search,
      ...f.filters,
      page: f.page,
      limit: CLIENTS_PAGE_SIZE,
    })
  );
  const rows = q.data?.rows ?? [];
  const columns = clientColumns({ t, lang: i18n.language, onOpen: setSelected });

  const chips = (values, labelOf) => values.map((value) => ({ value, label: labelOf(value) }));

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('platform.clients.title')}
        description={t('platform.clients.description')}
        actions={
          <Button onClick={() => newClient.setOpen(true)}>
            <span aria-hidden="true">+</span>
            {t('clients.new.button')}
          </Button>
        }
        className="pb-0"
      />

      <div className="flex flex-col gap-3">
        <SearchInput
          label={t('platform.clients.searchLabel')}
          value={f.searchText}
          onChange={f.setSearchText}
          className="w-full md:max-w-md"
        />
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <QuickFilter
            label={t('platform.clients.statusLabel')}
            value={f.filters.status}
            onChange={(v) => f.setFilter('status', v)}
            options={chips(SCHEMA.status, (v) =>
              v === 'all' ? t('platform.common.all') : t(`platform.status.${v}`)
            )}
          />
          <Select
            aria-label={t('clients.subscription.filterLabel')}
            value={f.filters.subscription}
            onValueChange={(v) => f.setFilter('subscription', v)}
            options={SCHEMA.subscription.map((v) => ({
              value: v,
              label: t(`clients.subscription.${v}`),
            }))}
            className="w-48"
          />
          <Select
            aria-label={t('clients.type.filterLabel')}
            value={f.filters.type}
            onValueChange={(v) => f.setFilter('type', v)}
            options={SCHEMA.type.map((v) => ({
              value: v,
              label: v === 'all' ? t('clients.type.all') : t(`clients.type.${v}`),
            }))}
            className="w-40"
          />
          <Select
            aria-label={t('platform.clients.planLabel')}
            value={f.filters.plan}
            onValueChange={(v) => f.setFilter('plan', v)}
            options={SCHEMA.plan.map((p) => ({
              value: p,
              label: p === 'all' ? t('platform.clients.allPlans') : t(`clients.plans.${p}`),
            }))}
            className="w-40"
          />
        </div>
      </div>

      <ListState
        query={q}
        isEmpty={rows.length === 0}
        hasFilters={f.hasFilters}
        onClearFilters={f.clearFilters}
        emptyTitle={t('platform.clients.emptyTitle')}
        emptyMessage={t('platform.clients.empty')}
        emptyAction={{ label: t('clients.new.button'), onClick: () => newClient.setOpen(true) }}
        rows={8}
      >
        <DataTable
          label={t('platform.clients.listLabel')}
          columns={columns}
          rows={rows}
          rowKey={(row) => row._id}
          className={q.isPlaceholderData ? 'opacity-60' : undefined}
        />
        <Pager pagination={q.data?.pagination} page={f.page} onPage={f.setPage} />
      </ListState>

      <ClientDetailHost
        client={selected}
        onClose={() => setSelected(null)}
        onLoginDetails={newClient.setLoginDetails}
      />
      <NewClientDialog
        open={newClient.open}
        onOpenChange={newClient.setOpen}
        onCreated={newClient.onCreated}
      />
      <LoginDetailsDialog
        details={newClient.loginDetails}
        onClose={() => newClient.setLoginDetails(null)}
      />
    </div>
  );
}
