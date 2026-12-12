import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Badge, Button, PageHeader, SearchInput } from '../../../design-system';
import DataTable from '../../reports/parts/DataTable';
import Pager from '../../stock/parts/Pager';
import QuickFilter from '../../stock/parts/QuickFilter';
import { formatDay } from '../clients/clientUtils';
import ListState from '../parts/ListState';
import { useClientFilters } from '../parts/useClientFilters';
import { peopleQuery } from '../platformQueries';

export const PEOPLE_PAGE_SIZE = 20;

const SCHEMA = {
  role: ['all', 'admin', 'manager', 'cashier'],
  status: ['all', 'active', 'inactive'],
  organizationId: 'text',
};

const ROLE_BADGE = { admin: 'primary', manager: 'info', cashier: 'neutral' };
const isObjectId = (v) => /^[a-f0-9]{24}$/i.test(v);

function peopleColumns(t, lang) {
  return [
    {
      key: 'name',
      label: t('platform.people.columns.name'),
      render: (u) => (
        <span className="block min-w-0">
          <span className="block truncate font-semibold text-fg">
            {[u.firstName, u.lastName].filter(Boolean).join(' ') || '—'}
          </span>
          <span dir="ltr" className="block truncate text-start text-caption text-muted">
            {u.email}
          </span>
        </span>
      ),
    },
    {
      key: 'client',
      label: t('platform.people.columns.client'),
      render: (u) => <span className="text-fg">{u.organizationName || '—'}</span>,
    },
    {
      key: 'role',
      label: t('platform.people.columns.role'),
      render: (u) => (
        <Badge variant={ROLE_BADGE[u.role] ?? 'neutral'}>{t(`roles.${u.role}`, u.role ?? '')}</Badge>
      ),
    },
    {
      key: 'status',
      label: t('platform.people.columns.status'),
      render: (u) => (
        <Badge variant={u.isActive ? 'success' : 'neutral'}>
          {u.isActive ? t('platform.people.status.active') : t('platform.people.status.inactive')}
        </Badge>
      ),
    },
    {
      key: 'joined',
      label: t('platform.people.columns.joined'),
      render: (u) => (
        <span className="whitespace-nowrap text-muted">{formatDay(u.createdAt, lang) || '—'}</span>
      ),
    },
  ];
}

/** Super Admin → People: owners, managers and cashiers of every client. */
export default function PeoplePage() {
  const { t, i18n } = useTranslation();
  const f = useClientFilters(SCHEMA);
  const organizationId = isObjectId(f.filters.organizationId) ? f.filters.organizationId : '';

  const q = useQuery(
    peopleQuery({
      search: f.search,
      role: f.filters.role,
      status: f.filters.status,
      organizationId,
      page: f.page,
      limit: PEOPLE_PAGE_SIZE,
    })
  );
  const rows = q.data?.rows ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('platform.people.title')}
        description={t('platform.people.description')}
        className="pb-0"
      />

      {organizationId && (
        <div
          data-testid="one-client-note"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-4 py-2"
        >
          <p className="text-body-sm text-fg">{t('platform.people.oneClient')}</p>
          <Button variant="ghost" size="sm" onClick={() => f.setFilter('organizationId', '')}>
            {t('platform.people.showEveryone')}
          </Button>
        </div>
      )}

      <div className="flex flex-col gap-3">
        <SearchInput
          label={t('platform.people.searchLabel')}
          value={f.searchText}
          onChange={f.setSearchText}
          className="w-full md:max-w-md"
        />
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <QuickFilter
            label={t('platform.people.roleLabel')}
            value={f.filters.role}
            onChange={(v) => f.setFilter('role', v)}
            options={SCHEMA.role.map((v) => ({
              value: v,
              label: v === 'all' ? t('platform.common.all') : t(`platform.people.roles.${v}`),
            }))}
          />
          <QuickFilter
            label={t('platform.people.statusLabel')}
            value={f.filters.status}
            onChange={(v) => f.setFilter('status', v)}
            options={SCHEMA.status.map((v) => ({
              value: v,
              label: v === 'all' ? t('platform.common.all') : t(`platform.people.status.${v}`),
            }))}
          />
        </div>
      </div>

      <ListState
        query={q}
        isEmpty={rows.length === 0}
        hasFilters={f.hasFilters}
        onClearFilters={f.clearFilters}
        emptyTitle={t('platform.people.emptyTitle')}
        emptyMessage={t('platform.people.empty')}
        rows={8}
      >
        <DataTable
          label={t('platform.people.listLabel')}
          columns={peopleColumns(t, i18n.language)}
          rows={rows}
          rowKey={(u) => u._id}
          className={q.isPlaceholderData ? 'opacity-60' : undefined}
        />
        <Pager pagination={q.data?.pagination} page={f.page} onPage={f.setPage} />
      </ListState>
    </div>
  );
}
