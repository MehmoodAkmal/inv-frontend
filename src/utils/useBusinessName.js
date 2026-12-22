import { useEffect, useState } from 'react';
import { getAccountProfile } from '../services/accountService';

/**
 * The shop's own name, for printed papers. The login answer doesn't carry it,
 * so it comes from the account profile and the last answer is kept on this
 * device (dp.businessName.<org>) so receipts still have it offline. '' when it
 * was never known. Uses no QueryClient.
 */

export const businessNameKey = (organizationId) => `dp.businessName.${organizationId ?? ''}`;

export function readCachedBusinessName(organizationId) {
  try {
    return window.localStorage.getItem(businessNameKey(organizationId)) ?? '';
  } catch {
    return '';
  }
}

export function writeCachedBusinessName(organizationId, name) {
  if (!name) return;
  try {
    window.localStorage.setItem(businessNameKey(organizationId), name);
  } catch {
    // storage full or blocked: the name just isn't there offline
  }
}

export function useBusinessName({ organizationId, online = true }) {
  const [fetched, setFetched] = useState({ organizationId: null, name: '' });

  useEffect(() => {
    if (!organizationId || !online) return undefined;
    let live = true;
    Promise.resolve()
      .then(() => getAccountProfile())
      .then((res) => {
        const name = res?.data?.data?.organization?.name;
        if (!name) return;
        writeCachedBusinessName(organizationId, name);
        if (live) setFetched({ organizationId, name });
      })
      .catch(() => {
        // keep the saved name
      });
    return () => {
      live = false;
    };
  }, [organizationId, online]);

  if (!organizationId) return '';
  return fetched.organizationId === organizationId ? fetched.name : readCachedBusinessName(organizationId);
}
