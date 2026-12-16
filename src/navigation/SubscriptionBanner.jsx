import { useContext } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { cn } from '../design-system';
import { formatDay } from '../pages/superadmin/clients/clientUtils';
import { bannerFor, useSubscription } from './useSubscription';

function Banner({ role }) {
  const { t, i18n } = useTranslation();
  const { data } = useSubscription();
  const view = bannerFor(data, role);
  if (!view) return null;
  const { date, end, ...rest } = view.values;
  const values = {
    ...rest,
    ...(date ? { date: formatDay(date, i18n.language) } : {}),
    ...(end ? { end: formatDay(end, i18n.language) } : {}),
  };
  return (
    <div
      role="status"
      data-testid="subscription-banner"
      data-tone={view.tone}
      className={cn(
        'flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b px-4 py-2 text-body-sm text-fg lg:px-6',
        view.tone === 'danger' ? 'border-danger/30 bg-danger/10' : 'border-warning/30 bg-warning/10'
      )}
    >
      <span className={cn('font-semibold', view.tone === 'danger' && 'text-danger')}>{t(view.key, values)}</span>
      <span>{t(view.action)}</span>
    </div>
  );
}

/** Subscription reminder above the page (AppShell and the Counter). */
export default function SubscriptionBanner() {
  // Without a query client (some tests) there is nothing to ask.
  const qc = useContext(QueryClientContext);
  const { user } = useAuth();
  if (!qc || !user || user.role === 'superAdmin') return null;
  return <Banner role={user.role} />;
}
