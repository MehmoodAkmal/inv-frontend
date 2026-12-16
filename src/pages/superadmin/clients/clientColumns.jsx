import { Button } from '../../../design-system';
import ClientStatusBadge from '../parts/ClientStatusBadge';
import PlanBadge from '../parts/PlanBadge';
import SubscriptionBadge from './SubscriptionBadge';
import TypeBadge from './TypeBadge';
import { formatDay, typeOf } from './clientUtils';

const count = (n) => <span className="money">{Number(n ?? 0).toLocaleString('en-US')}</span>;

/** Columns for the Clients table (pages/reports/parts/DataTable). No sorting: the list is paged on the server. */
export function clientColumns({ t, lang, onOpen }) {
  return [
    {
      key: 'name',
      label: t('platform.clients.columns.client'),
      render: (row) => (
        <span className="font-semibold text-fg">{row.name || t('platform.common.unnamed')}</span>
      ),
    },
    {
      key: 'plan',
      label: t('platform.clients.columns.plan'),
      render: (row) => <PlanBadge plan={row.subscriptionPlan} />,
    },
    {
      key: 'type',
      label: t('platform.clients.columns.type'),
      render: (row) => <TypeBadge type={typeOf(row)} />,
    },
    {
      key: 'paidUntil',
      label: t('clients.fields.paidUntil'),
      render: (row) => <SubscriptionBadge subscription={row.subscription} />,
    },
    {
      key: 'status',
      label: t('platform.clients.columns.status'),
      render: (row) => <ClientStatusBadge isActive={row.isActive} />,
    },
    {
      key: 'branches',
      label: t('platform.clients.columns.branches'),
      align: 'end',
      render: (row) => count(row.branchCount),
    },
    {
      key: 'people',
      label: t('platform.clients.columns.people'),
      align: 'end',
      render: (row) => count(row.userCount),
    },
    {
      key: 'addedOn',
      label: t('platform.clients.columns.addedOn'),
      render: (row) => (
        <span className="whitespace-nowrap text-muted">{formatDay(row.createdAt, lang) || '—'}</span>
      ),
    },
    {
      key: 'open',
      label: <span className="sr-only">{t('platform.clients.columns.open')}</span>,
      align: 'end',
      render: (row) => (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => onOpen(row)}
          aria-label={t('platform.clients.openClient', { name: row.name || t('platform.common.unnamed') })}
        >
          {t('platform.common.open')}
        </Button>
      ),
    },
  ];
}
