import axios from 'axios';

// Dynamically normalize API base URL (supports full backend URL or relative path)
const getBaseURL = () => {
  const url = import.meta.env.VITE_API_URL?.trim();
  if (!url) return '/api/v1';
  const cleanUrl = url.replace(/\/+$/, '');
  if (cleanUrl.endsWith('/api/v1')) {
    return cleanUrl;
  }
  return `${cleanUrl}/api/v1`;
};

const api = axios.create({
  baseURL: getBaseURL(),
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

const AUTH_ERRORS = [
  'jwt malformed',
  'jwt expired',
  'invalid signature',
  'invalid token',
  'Authentication token is required',
  'Invalid authentication token',
];

const isAuthError = (error) => {
  const status = error.response?.status;
  const message = error.response?.data?.message ?? '';
  if (status === 401) return true;
  if (status === 400 && AUTH_ERRORS.some((m) => message.toLowerCase().includes(m.toLowerCase())))
    return true;
  return false;
};

// The organization can't use the app right now (plan ended, or suspended).
export const BLOCKED_CODES = ['SUBSCRIPTION_EXPIRED', 'ORG_SUSPENDED'];

/**
 * A 403 saying the organization is blocked: { code, type, paidUntil, graceEndsOn },
 * else null. The sign in request itself never counts (Login explains it inline).
 */
export function blockedInfo(error) {
  if (error?.response?.status !== 403) return null;
  const data = error.response.data ?? {};
  if (!BLOCKED_CODES.includes(data.code)) return null;
  if (/(^|\/)login\/?$/.test(error.config?.url ?? '')) return null;
  return {
    code: data.code,
    type: data.type ?? null,
    paidUntil: data.paidUntil ?? null,
    graceEndsOn: data.graceEndsOn ?? null,
  };
}

// A screen still showed a feature the shop no longer has: ask again, not too often
const FEATURE_REFRESH_MS = 30_000;
let featureRefreshAt = 0;

function onFeatureRefused(error) {
  if (error.response?.status !== 403 || error.response.data?.code !== 'FEATURE_NOT_AVAILABLE') return;
  if (Date.now() - featureRefreshAt < FEATURE_REFRESH_MS) return;
  featureRefreshAt = Date.now();
  window.dispatchEvent(new CustomEvent('features:refresh'));
}

api.interceptors.response.use(
  (res) => res,
  (error) => {
    onFeatureRefused(error);
    const blocked = blockedInfo(error);
    if (blocked && localStorage.getItem('token')) {
      // The token is KEPT: offline sales made before the plan ended still sync
      // with it, and the owner can still ask for /account/subscription.
      // AuthContext shows the "plan ended" / "suspended" page instead of the app.
      window.dispatchEvent(new CustomEvent('subscription:blocked', { detail: blocked }));
    }
    if (isAuthError(error)) {
      // Only a request made while signed in can end a session. A wrong password
      // on the sign in page is also a 401, but there is no session to end.
      const hadSession = Boolean(localStorage.getItem('token'));
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      if (hadSession) {
        // AuthContext signs out and the sign in page explains why.
        window.dispatchEvent(
          new CustomEvent('auth:logout', { detail: { reason: 'sessionEnded' } })
        );
      }
    }
    return Promise.reject(error);
  }
);

export default api;
