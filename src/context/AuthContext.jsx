import { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { login as loginApi } from '../services/authService';
import { getMyPermissions } from '../services/permissionService';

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

  const login = useCallback(async (credentials) => {
    const { data } = await loginApi(credentials);
    persist(data.user, data.token);
    setAuthNotice(null);
    return data;
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setToken(null);
    setUser(null);
    setPermissions(null);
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
