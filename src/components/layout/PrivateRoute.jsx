import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import SetPasswordPage from '../../pages/auth/SetPasswordPage';
import SubscriptionBlockedPage from '../../pages/auth/SubscriptionBlockedPage';

/** True while the person still uses the temporary password they were sent. */
function needsNewPassword(user) {
  return Boolean(user?.mustChangePassword) && user.role !== 'superAdmin';
}

/**
 * Redirects unauthenticated users to /login.
 * While the organization is blocked (plan ended, or suspended) every protected
 * route shows SubscriptionBlockedPage instead (never for the Super Admin).
 * Until a new owner replaces their temporary password, every protected route
 * shows the "Set your new password" screen instead of the app.
 */
export default function PrivateRoute() {
  const { isAuthenticated, user, blocked } = useAuth();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (blocked && user?.role !== 'superAdmin') return <SubscriptionBlockedPage />;
  if (needsNewPassword(user)) return <SetPasswordPage />;
  return <Outlet />;
}
