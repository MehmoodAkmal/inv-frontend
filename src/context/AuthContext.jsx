import { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { login as loginApi } from '../services/authService';
import { getSubscription } from '../services/accountService';
import { getMyPermissions } from '../services/permissionService';
import { SUBSCRIPTION_KEY } from './subscriptionKey';

/** Why the app is blocked, from a subscription summary (null when it is not). */
function blockedFromSummary(summary) {
  if (!summary?.blocked) return null;
  return {
    code: 'SUBSCRIPTION_EXPIRED',
    type: summary.type ?? null,
    paidUntil: summary.paidUntil ?? null,
    graceEndsOn: summary.graceEndsOn ?? null,
  };
}

const AuthContext = createContext(null);

function loadPersistedUser() {
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(loadPersistedUser);
  const [token, setToken] = useState(() => localStorage.getItem('token') || null);
  const [permissions, setPermissions] = useState(null);
  const [permissionsLoading, setPermissionsLoading] = useState(Boolean(token));
  // Why the person was signed out (e.g. 'sessionEnded'), shown on the sign in page.
  const [authNotice, setAuthNotice] = useState(null);
  // The organization can't use the app: { code: 'SUBSCRIPTION_EXPIRED' | 'ORG_SUSPENDED',
  // type, paidUntil, graceEndsOn } or null. PrivateRoute shows SubscriptionBlockedPage.
  const [blocked, setBlocked] = useState(null);
  // Null without a QueryClientProvider (some tests): then there is no cache to update.
  const qc = useContext(QueryClientContext);

  useEffect(() => {
    if (!token || !user || ['admin', 'superAdmin'].includes(user.role)) {
      setPermissions(null);
      setPermissionsLoading(false);
      return;
    }
    let active = true;
    setPermissionsLoading(true);
    getMyPermissions()
      .then(({ data }) => {
        if (active) setPermissions(data.data.permissions);
      })
      .catch(() => {
        if (active) setPermissions({});
      })
      .finally(() => {
        if (active) setPermissionsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, user?.id, user?.role]);

  const persist = (userData, jwt) => {
    localStorage.setItem('token', jwt);
    localStorage.setItem('user', JSON.stringify(userData));
    setToken(jwt);
    setUser(userData);
  };

  const login = useCallback(
    async (credentials) => {
      const { data } = await loginApi(credentials);
      const summary = data.user?.subscription ?? null;
      // When the summary was read, so useSubscription knows how fresh it is.
      const userData = summary ? { ...data.user, subscriptionCheckedAt: Date.now() } : data.user;
      qc?.removeQueries({ queryKey: SUBSCRIPTION_KEY });
      if (summary) qc?.setQueryData(SUBSCRIPTION_KEY, summary);
      persist(userData, data.token);
      setBlocked(blockedFromSummary(summary));
      setAuthNotice(null);
      return data;
    },
    [qc]
  );

  const logout = useCallback(() => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setToken(null);
    setUser(null);
    setPermissions(null);
    setBlocked(null);
    qc?.removeQueries({ queryKey: SUBSCRIPTION_KEY });
  }, [qc]);

  /**
   * Ask the server again ("Check again" on the blocked page). Resolves with the
   * summary; unblocks the app (and reloads its data) once the plan is renewed.
   * A refusal (still expired, suspended) rejects, and the API client keeps the
   * page blocked.
   */
  const refreshSubscription = useCallback(async () => {
    const res = await getSubscription();
    const summary = res?.data?.data ?? null;
    if (summary) qc?.setQueryData(SUBSCRIPTION_KEY, summary);
    const stillBlocked = blockedFromSummary(summary);
    setBlocked(stillBlocked);
    if (!stillBlocked) qc?.invalidateQueries();
    return summary;
  }, [qc]);

  // The API client fires 'subscription:blocked' on a 403 SUBSCRIPTION_EXPIRED or
  // ORG_SUSPENDED while signed in. The session (and token) stay.
  useEffect(() => {
    const onBlocked = (event) => {
      if (!localStorage.getItem('token')) return;
      setBlocked(event.detail ?? { code: 'SUBSCRIPTION_EXPIRED' });
    };
    window.addEventListener('subscription:blocked', onBlocked);
    return () => window.removeEventListener('subscription:blocked', onBlocked);
  }, []);

  const clearAuthNotice = useCallback(() => setAuthNotice(null), []);

  // The API client fires 'auth:logout' when the server ends the session
  // (password reset by the Dukaan Plus team, account switched off, token expired).
  useEffect(() => {
    const onSessionEnded = (event) => {
      logout();
      setAuthNotice(event.detail?.reason ?? 'sessionEnded');
    };
    window.addEventListener('auth:logout', onSessionEnded);
    return () => window.removeEventListener('auth:logout', onSessionEnded);
  }, [logout]);

  const updateUser = useCallback((nextUserOrUpdater) => {
    setUser((prev) => {
      const updated =
        typeof nextUserOrUpdater === 'function'
          ? nextUserOrUpdater(prev)
          : { ...prev, ...nextUserOrUpdater };
      localStorage.setItem('user', JSON.stringify(updated));
      return updated;
    });
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        permissions,
        permissionsLoading,
        login,
        logout,
        updateUser,
        authNotice,
        clearAuthNotice,
        blocked,
        refreshSubscription,
        isAuthenticated: !!token,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
