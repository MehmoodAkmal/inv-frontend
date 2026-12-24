import { createContext, useContext, useState, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { login as loginApi } from '../services/authService';
import { getSubscription } from '../services/accountService';
import { getMyPermissions } from '../services/permissionService';
import { SUBSCRIPTION_KEY } from './subscriptionKey';
import { catalogStore } from '../pages/counter/offline/db';
import { setShownPerson, signedInAs, storedUser, tabProblem, tokenPerson } from '../utils/session';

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

/** Coming back to the app asks for permissions again, at most this often. */
const PERMISSIONS_REFRESH_MS = 60 * 1000;

const AuthContext = createContext(null);

/**
 * Forget everything the last person loaded: the query cache (requests still
 * running are dropped, so they cannot fill it again) and the Counter's saved
 * catalog. Sales waiting to be sent (queueStore) are NEVER touched here.
 */
function forgetLoadedData(qc) {
  qc?.clear();
  // Not awaited: IndexedDB runs this before any catalog saved afterwards
  (async () => catalogStore.clear())().catch(() => {}); // storage blocked: nothing was saved
}

/**
 * The sign-in this tab starts with. When the saved token and the saved user are
 * two different people (an old version of the app could mix them), neither can
 * be trusted: start signed out.
 */
function loadSession() {
  const user = storedUser();
  const token = localStorage.getItem('token') || null;
  const owner = token && tokenPerson(token);
  if (owner && user?.id && String(user.id) !== owner) {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    return { user: null, token: null, notice: 'sessionEnded' };
  }
  return { user, token, notice: null };
}

/** Save the shown person's details, unless another person signed in meanwhile. */
function saveUser(user) {
  if (!tabProblem()) localStorage.setItem('user', JSON.stringify(user));
}

export function AuthProvider({ children }) {
  const [start] = useState(loadSession);
  const [user, setUser] = useState(start.user);
  // The token this tab signed in with. Requests read the saved one instead (api.js):
  // it may be newer, and changing this one would reload the screens.
  const [token, setToken] = useState(start.token);
  const [permissions, setPermissions] = useState(null);
  const [permissionsLoading, setPermissionsLoading] = useState(Boolean(token));
  // Why the person was signed out (e.g. 'sessionEnded'), shown on the sign in page.
  const [authNotice, setAuthNotice] = useState(start.notice);
  // The organization can't use the app: { code: 'SUBSCRIPTION_EXPIRED' | 'ORG_SUSPENDED',
  // type, paidUntil, graceEndsOn } or null. PrivateRoute shows SubscriptionBlockedPage.
  const [blocked, setBlocked] = useState(null);
  // Null without a QueryClientProvider (some tests): then there is no cache to update.
  const qc = useContext(QueryClientContext);
  // When permissions were last asked for
  const permissionsAskedAt = useRef(0);

  // Before any screen asks the server: who this tab shows. Later changes are
  // told by persist and logout, at the same moment as the saved sign-in.
  useLayoutEffect(() => {
    setShownPerson(start.token ? start.user?.id : null);
    return () => setShownPerson(null);
  }, [start]);

  useEffect(() => {
    if (!token || !user || ['admin', 'superAdmin'].includes(user.role)) {
      setPermissions(null);
      setPermissionsLoading(false);
      return;
    }
    let active = true;
    setPermissionsLoading(true);
    permissionsAskedAt.current = Date.now();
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
    // The owner may have changed this person's access: ask again when the app is
    // opened again. A failed try keeps what we have.
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - permissionsAskedAt.current < PERMISSIONS_REFRESH_MS) return;
      permissionsAskedAt.current = Date.now();
      getMyPermissions()
        .then(({ data }) => {
          if (active && data.data.permissions) setPermissions(data.data.permissions);
        })
        .catch(() => {});
    };
    // A refused feature: the menu permissions changed too (already throttled)
    const onRefresh = () => {
      permissionsAskedAt.current = 0;
      onVisible();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('features:refresh', onRefresh);
    return () => {
      active = false;
      window.removeEventListener('features:refresh', onRefresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [token, user?.id, user?.role]);

  const persist = (userData, jwt) => {
    setShownPerson(userData?.id);
    // The token last: when other tabs notice it, the new name is already there
    localStorage.setItem('user', JSON.stringify(userData));
    localStorage.setItem('token', jwt);
    setToken(jwt);
    setUser(userData);
  };

  const login = useCallback(
    async (credentials) => {
      const { data } = await loginApi(credentials);
      const summary = data.user?.subscription ?? null;
      // When the summary was read, so useSubscription knows how fresh it is.
      const userData = summary ? { ...data.user, subscriptionCheckedAt: Date.now() } : data.user;
      forgetLoadedData(qc);
      if (summary) qc?.setQueryData(SUBSCRIPTION_KEY, summary);
      persist(userData, data.token);
      setBlocked(blockedFromSummary(summary));
      setAuthNotice(null);
      return data;
    },
    [qc]
  );

  const logout = useCallback(() => {
    // Never sign out another person who signed in in another tab
    if (tabProblem() !== 'other') {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
    }
    setShownPerson(null);
    setToken(null);
    setUser(null);
    setPermissions(null);
    setBlocked(null);
    forgetLoadedData(qc);
  }, [qc]);

  /**
   * Ask the server again ("Check again" on the blocked page). Resolves with the
   * summary; unblocks the app (and reloads its data) once the plan is renewed.
   * A refusal (still expired, suspended) rejects, and the API client keeps the
   * page blocked.
   */
  const refreshSubscription = useCallback(async () => {
    const asker = signedInAs();
    const res = await getSubscription();
    if (signedInAs() !== asker) return null; // signed out meanwhile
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

  /** Store which features are off for this shop, when the server says something new. */
  const applyDisabledFeatures = useCallback((list) => {
    if (!Array.isArray(list)) return;
    setUser((prev) => {
      if (!prev || JSON.stringify(prev.disabledFeatures ?? []) === JSON.stringify(list)) return prev;
      const updated = { ...prev, disabledFeatures: list };
      saveUser(updated);
      return updated;
    });
  }, []);

  // 'features:disabled': a fresh subscription summary (useSubscription).
  // 'features:refresh': the server refused a feature this screen still showed.
  useEffect(() => {
    const onDisabled = (event) => applyDisabledFeatures(event.detail);
    const onRefresh = () => {
      if (!localStorage.getItem('token')) return;
      const asker = signedInAs();
      getSubscription()
        .then((res) => {
          const summary = res?.data?.data;
          if (!summary || signedInAs() !== asker) return;
          qc?.setQueryData(SUBSCRIPTION_KEY, summary);
          applyDisabledFeatures(summary.disabledFeatures);
        })
        .catch(() => {});
    };
    window.addEventListener('features:disabled', onDisabled);
    window.addEventListener('features:refresh', onRefresh);
    return () => {
      window.removeEventListener('features:disabled', onDisabled);
      window.removeEventListener('features:refresh', onRefresh);
    };
  }, [applyDisabledFeatures, qc]);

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

  // The same person signed in again, or changed their details, in another tab:
  // carry on with the new details. (Someone else, or signed out: TabSessionGuard.)
  useEffect(() => {
    const onStorage = (event) => {
      if (event.key !== null && event.key !== 'user' && event.key !== 'token') return;
      const saved = storedUser();
      if (!saved || tabProblem()) return;
      setUser((prev) =>
        prev?.id && String(prev.id) === String(saved.id) && JSON.stringify(prev) !== JSON.stringify(saved)
          ? saved
          : prev
      );
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const updateUser = useCallback((nextUserOrUpdater) => {
    setUser((prev) => {
      const updated =
        typeof nextUserOrUpdater === 'function'
          ? nextUserOrUpdater(prev)
          : { ...prev, ...nextUserOrUpdater };
      saveUser(updated);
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
