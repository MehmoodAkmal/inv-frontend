import { keepPreviousData } from '@tanstack/react-query';
import {
  getAdminOrganizations,
  getAllUsers,
  getMostActiveOrgs,
  getOrganizationDetail,
  getPlatformStats,
  getSignupTrend,
} from '../../services/organizationService';

// TanStack Query options for the Super Admin pages. Every key starts with
// 'platform' so refreshPlatform() can refresh them all after a change.

const unwrap = (res) => res?.data?.data;

/** List endpoints: rows plus the server's pagination. */
const unwrapList = (res) => ({
  rows: Array.isArray(res?.data?.data) ? res.data.data : [],
  pagination: res?.data?.pagination ?? { total: 0, page: 1, totalPages: 1 },
});

/** Drops empty and "all" values so only real filters reach the server. */
export function cleanParams(params = {}) {
  return Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== 'all')
  );
}

/** Numbers for the Home cards. */
export const statsQuery = () => ({
  queryKey: ['platform', 'stats'],
  queryFn: () => getPlatformStats().then(unwrap),
});

/** params: search, status, plan, type, subscription, page, limit */
export const clientsQuery = (params = {}) => {
  const clean = cleanParams(params);
  return {
    queryKey: ['platform', 'clients', clean],
    queryFn: () => getAdminOrganizations(clean).then(unwrapList),
    placeholderData: keepPreviousData,
  };
};

export const clientDetailQuery = (id) => ({
  queryKey: ['platform', 'client', id],
  queryFn: () => getOrganizationDetail(id).then(unwrap),
  enabled: Boolean(id),
});

/** [{ date: 'YYYY-MM-DD', count }] — every day, in Pakistan time. */
export const signupTrendQuery = (days) => ({
  queryKey: ['platform', 'signup-trend', days],
  queryFn: () =>
    getSignupTrend({ days }).then((res) => {
      const rows = unwrap(res);
      return Array.isArray(rows) ? rows : [];
    }),
  placeholderData: keepPreviousData,
});

/**
 * Top 10 clients by number of sales. Only the name and the count are kept:
 * money is never shown on these pages, even if the server sent it.
 */
export const busiestQuery = (days) => ({
  queryKey: ['platform', 'busiest', days],
  queryFn: () =>
    getMostActiveOrgs({ limit: 10, days }).then((res) => {
      const rows = unwrap(res);
      return (Array.isArray(rows) ? rows : []).map((r) => ({
        organizationId: r.organizationId ? String(r.organizationId) : null,
        organizationName: r.organizationName || '',
        saleCount: Number(r.saleCount) || 0,
      }));
    }),
  placeholderData: keepPreviousData,
});

/** params: search, role, status, organizationId, page, limit */
export const peopleQuery = (params = {}) => {
  const clean = cleanParams(params);
  return {
    queryKey: ['platform', 'people', clean],
    queryFn: () => getAllUsers(clean).then(unwrapList),
    placeholderData: keepPreviousData,
  };
};

/** After any change to a client: stats, lists, details and charts. */
export function refreshPlatform(qc) {
  return qc.invalidateQueries({ queryKey: ['platform'] });
}
