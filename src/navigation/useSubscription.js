import { useContext } from 'react';
import { QueryClient, QueryClientContext, useQuery } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { SUBSCRIPTION_KEY } from '../context/subscriptionKey';
import { getSubscription } from '../services/accountService';
import { signedInAs } from '../utils/session';

export const SUBSCRIPTION_STALE_MS = 2 * 60 * 1000;

// Screens rendered without a QueryClientProvider (some tests) get an idle
// client: the query is off and the data is the sign in copy, if any.
let idleClient = null;
const idle = () => (idleClient ??= new QueryClient());

/** Fetch the summary; a blocked one tells AuthContext (same event as the API client's 403). */
async function fetchSubscription() {
  const asker = signedInAs();
  const res = await getSubscription();
  const summary = res?.data?.data ?? null;
  // Signed out meanwhile: tell nobody, the next person may be from another shop
  if (signedInAs() !== asker) return null;
  if (summary?.blocked) {
    window.dispatchEvent(
      new CustomEvent('subscription:blocked', {
        detail: {
          code: 'SUBSCRIPTION_EXPIRED',
          type: summary.type ?? null,
          paidUntil: summary.paidUntil ?? null,
          graceEndsOn: summary.graceEndsOn ?? null,
        },
      })
    );
  }
  // AuthContext copies this onto the signed-in user, so it also works offline
  if (Array.isArray(summary?.disabledFeatures)) {
    window.dispatchEvent(new CustomEvent('features:disabled', { detail: summary.disabledFeatures }));
  }
  return summary;
}

/**
 * The signed-in organization's subscription summary from the server:
 * { type, status, subscriptionStart, paidUntil, graceDays, graceEndsOn,
 *   accessEndsAt, daysLeft, graceDaysLeft, blocked }.
 * Starts from the copy the sign in answer brought (user.subscription), then
 * re-checks when the window gets focus (at most every 2 minutes). Never asked for
 * the Super Admin (no organization). The status rules live on the server only.
 */
export function useSubscription() {
  const { user, isAuthenticated } = useAuth();
  const qc = useContext(QueryClientContext);
  const signedIn = isAuthenticated !== false && Boolean(user) && user?.role !== 'superAdmin';
  const enabled = signedIn && Boolean(qc);
  const seed = user?.subscription ?? undefined;
  const query = useQuery({
    queryKey: SUBSCRIPTION_KEY,
    queryFn: fetchSubscription,
    enabled,
    staleTime: SUBSCRIPTION_STALE_MS,
    refetchOnWindowFocus: true,
    retry: false,
    initialData: signedIn ? seed : undefined,
    initialDataUpdatedAt: seed ? (user?.subscriptionCheckedAt ?? 0) : undefined,
  }, qc ?? idle());
  // The idle client is shared, so its cache is never trusted: only the sign in copy.
  return qc ? query : { ...query, data: signedIn ? seed : undefined, refetch: async () => undefined };
}

/**
 * What the banner says for a subscription summary and role, or null:
 *  - grace (plan ended, still working for a few days): everyone, red.
 *  - due_soon (ends within 7 days): the owner only, amber.
 *  - nothing for active, no_date, unlimited (and never for the Super Admin).
 * Trial and paid plans have their own wording.
 */
export function bannerFor(summary, role) {
  if (!summary || role === 'superAdmin') return null;
  const kind = summary.type === 'trial' ? 'Trial' : 'Paid';
  const action = role === 'admin' ? 'subscription.banner.ownerAction' : 'subscription.banner.staffAction';
  if (summary.status === 'grace') {
    return {
      tone: 'danger',
      key: `subscription.banner.grace${kind}`,
      values: { count: Math.max(0, Number(summary.graceDaysLeft) || 0), date: summary.paidUntil, end: summary.graceEndsOn },
      action,
    };
  }
  if (summary.status === 'due_soon' && role === 'admin') {
    const days = Math.max(0, Number(summary.daysLeft) || 0);
    return {
      tone: 'warning',
      key: days === 0 ? `subscription.banner.dueSoon${kind}Today` : `subscription.banner.dueSoon${kind}`,
      values: { count: days, date: summary.paidUntil },
      action,
    };
  }
  return null;
}
