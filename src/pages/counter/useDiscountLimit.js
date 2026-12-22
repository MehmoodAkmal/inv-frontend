import { useEffect, useState } from 'react';
import { getAccountProfile } from '../../services/accountService';
import { DEFAULT_DISCOUNT_LIMITS, discountLimitFor } from './discountRules';

const cacheKey = (orgId) => `dp.discountLimits.${orgId ?? 'org'}`;

function readCache(orgId) {
  try {
    const raw = JSON.parse(localStorage.getItem(cacheKey(orgId)) ?? 'null');
    if (raw && Number.isFinite(Number(raw.manager)) && Number.isFinite(Number(raw.cashier))) {
      return { manager: Number(raw.manager), cashier: Number(raw.cashier) };
    }
  } catch {
    /* no saved copy */
  }
  return null;
}

/**
 * The most this person may discount, in percent of the sale (null for the
 * owner). The owner's two numbers come from the account profile; the last
 * answer is kept on this device (dp.discountLimits.<org>) so it is known
 * offline too, else the server's own defaults (10 manager, 5 cashier).
 */
export function useDiscountLimit({ user, online }) {
  const orgId = user?.organizationId;
  const isOwner = user?.role === 'admin' || user?.role === 'superAdmin';
  const [limits, setLimits] = useState(() => readCache(orgId) ?? DEFAULT_DISCOUNT_LIMITS);

  const signedIn = Boolean(user);
  useEffect(() => {
    if (isOwner || !online || !signedIn) return undefined;
    let live = true;
    Promise.resolve()
      .then(() => getAccountProfile())
      .then((res) => {
        const org = res?.data?.data?.organization;
        if (!live || !org) return;
        const next = {
          manager: Number(org.discountLimitManager ?? DEFAULT_DISCOUNT_LIMITS.manager),
          cashier: Number(org.discountLimitCashier ?? DEFAULT_DISCOUNT_LIMITS.cashier),
        };
        setLimits(next);
        try {
          localStorage.setItem(cacheKey(orgId), JSON.stringify(next));
        } catch {
          /* storage full or blocked */
        }
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [isOwner, online, signedIn, orgId]);

  return discountLimitFor(user?.role, limits);
}
