import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, Card, CardHeader, EmptyState, PageHeader, cn, focusRing } from '../../design-system';
import ListSkeleton from '../stock/parts/ListSkeleton';
import ClientDetailHost from './clients/ClientDetailHost';
import LoginDetailsDialog from './clients/LoginDetailsDialog';
import NewClientDialog from './clients/NewClientDialog';
import SubscriptionBadge from './clients/SubscriptionBadge';
import TypeBadge from './clients/TypeBadge';
import { SUBSCRIPTION_TYPES } from './clients/clientUtils';
import { useNewClient } from './clients/useNewClient';
import NewClientsChart from './parts/NewClientsChart';
import StatLinkCard from './parts/StatLinkCard';
import { clientsQuery, signupTrendQuery, statsQuery } from './platformQueries';

const ATTENTION_LIMIT = 5;

/** A count for a card; '—' when the server did not send it (older server). */
const fmtCount = (n) =>
  typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString('en-US') : '—';

function StatCards({ q }) {
  const { t } = useTranslation();
  const s = q.data ?? {};
  if (q.isError && !q.data) {
    return (
      <EmptyState
        title={t('platform.common.loadErrorTitle')}
        message={t('platform.common.loadError')}
        action={{ label: t('platform.common.retry'), onClick: () => q.refetch() }}
      />
    );
  }
  const loading = q.isLoading;
  const counts = s.subscriptionCounts ?? {};
  const expired = counts.expired;
  const grace = counts.grace;
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      <StatLinkCard
        testId="card-clients"
        to="/superadmin/organizations"
        label={t('platform.home.cards.clients')}
        value={fmtCount(s.totalOrganizations)}
        detail={t('platform.home.cards.clientsDetail', { count: fmtCount(s.activeOrganizations) })}
        loading={loading}
      />
      <StatLinkCard
        testId="card-expired"
        to="/superadmin/organizations?subscription=expired"
        label={t('platform.home.cards.expired')}
        value={fmtCount(expired)}
        detail={t('platform.home.cards.expiredDetail')}
        tone={expired > 0 ? 'danger' : undefined}
        loading={loading}
      />
      <StatLinkCard
        testId="card-grace"
        to="/superadmin/organizations?subscription=grace"
        label={t('platform.home.cards.grace')}
        value={fmtCount(grace)}
        detail={t('platform.home.cards.graceDetail')}
        tone={grace > 0 ? 'warning' : undefined}
        loading={loading}
      />
      <StatLinkCard
        testId="card-due-soon"
        to="/superadmin/organizations?subscription=due_soon"
        label={t('platform.home.cards.dueSoon')}
        value={fmtCount(counts.due_soon)}
        detail={t('platform.home.cards.dueSoonDetail')}
        loading={loading}
      />
      <StatLinkCard
        testId="card-trials-ending"
        to="/superadmin/organizations?subscription=due_soon&type=trial"
        label={t('platform.home.cards.trialsEnding')}
        value={fmtCount(s.trialsEndingSoon)}
        detail={t('platform.home.cards.trialsEndingDetail')}
        loading={loading}
      />
      <StatLinkCard
        testId="card-suspended"
        to="/superadmin/organizations?status=suspended"
        label={t('platform.home.cards.suspended')}
        value={fmtCount(s.suspendedOrganizations)}
        detail={t('platform.home.cards.suspendedDetail')}
        loading={loading}
      />
      <StatLinkCard
        testId="card-new"
        to="/superadmin/signup-trends"
        label={t('platform.home.cards.newThisMonth')}
        value={fmtCount(s.newOrganizationsThisMonth)}
        detail={t('platform.home.cards.newThisMonthDetail')}
        loading={loading}
      />
      <StatLinkCard
        testId="card-branches"
        label={t('platform.home.cards.branches')}
        value={fmtCount(s.totalBranches)}
        detail={t('platform.home.cards.people', { count: Number(s.totalUsers) || 0 })}
        loading={loading}
      />
    </div>
  );
}

/** How many clients are on each type, each linking to the filtered list. */
function TypeBreakdown({ q }) {
  const { t } = useTranslation();
  const typeCounts = q.data?.typeCounts;
  if (!typeCounts) return null;
  return (
    <Card>
      <CardHeader title={t('platform.home.types.title')} />
      <ul className="grid grid-cols-3 divide-x divide-border rtl:divide-x-reverse" data-testid="type-breakdown">
        {SUBSCRIPTION_TYPES.map((type) => (
          <li key={type}>
            <Link
              to={`/superadmin/organizations?type=${type}`}
              className={cn('flex flex-col items-start gap-1 px-4 py-3 hover:bg-fg/5', focusRing)}
            >
              <TypeBadge type={type} />
              <span className="money text-title font-bold text-fg">{fmtCount(typeCounts[type])}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function NeedsAttention({ onOpen }) {
  const { t } = useTranslation();
  const q = useQuery(clientsQuery({ subscription: 'expired', limit: ATTENTION_LIMIT }));
  const rows = q.data?.rows ?? [];
  const total = q.data?.pagination?.total ?? rows.length;

  let body;
  if (q.isLoading) body = <ListSkeleton rows={3} className="h-12" />;
  else if (q.isError && !q.data) {
    body = (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-body-sm text-muted">{t('platform.common.loadError')}</p>
        <Button variant="secondary" size="sm" onClick={() => q.refetch()}>
          {t('platform.common.retry')}
        </Button>
      </div>
    );
  } else if (rows.length === 0) {
    body = <p className="text-body-sm text-muted">{t('platform.home.attention.allPaid')}</p>;
  } else {
    body = (
      <ul className="divide-y divide-border" data-testid="attention-list">
        {rows.map((row) => (
          <li key={row._id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div className="min-w-0">
              <p className="truncate text-body-sm font-semibold text-fg">
                {row.name || t('platform.common.unnamed')}
              </p>
              <SubscriptionBadge subscription={row.subscription} />
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onOpen(row)}
              aria-label={t('platform.clients.openClient', { name: row.name })}
            >
              {t('platform.common.open')}
            </Button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Card>
      <CardHeader
        title={t('platform.home.attention.title')}
        description={t('platform.home.attention.sub')}
        action={
          total > 0 && (
            <Button asChild variant="ghost" size="sm">
              <Link to="/superadmin/organizations?subscription=expired">
                {t('platform.home.attention.seeAll')}
              </Link>
            </Button>
          )
        }
      />
      <div className="px-4 py-3">{body}</div>
    </Card>
  );
}

function NewClientsCard() {
  const { t } = useTranslation();
  const q = useQuery(signupTrendQuery(30));
  return (
    <Card>
      <CardHeader
        title={t('platform.home.trend.title')}
        action={
          <Button asChild variant="ghost" size="sm">
            <Link to="/superadmin/signup-trends">{t('platform.home.trend.seeMore')}</Link>
          </Button>
        }
      />
      <div className="p-4">
        {q.isError && !q.data ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-body-sm text-muted">{t('platform.common.loadError')}</p>
            <Button variant="secondary" size="sm" onClick={() => q.refetch()}>
              {t('platform.common.retry')}
            </Button>
          </div>
        ) : (
          <NewClientsChart data={q.data ?? []} loading={q.isLoading} />
        )}
      </div>
    </Card>
  );
}

/** Super Admin → Home: today's numbers, clients by type, whose plan has ended, and new clients. */
export default function PlatformHomePage() {
  const { t } = useTranslation();
  const stats = useQuery(statsQuery());
  const newClient = useNewClient();
  const [selected, setSelected] = useState(null);

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('platform.home.title')}
        description={t('platform.home.description')}
        actions={
          <Button onClick={() => newClient.setOpen(true)}>
            <span aria-hidden="true">+</span>
            {t('clients.new.button')}
          </Button>
        }
        className="pb-0"
      />
      <StatCards q={stats} />
      <TypeBreakdown q={stats} />
      <div className="grid gap-6 lg:grid-cols-2">
        <NeedsAttention onOpen={setSelected} />
        <NewClientsCard />
      </div>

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
