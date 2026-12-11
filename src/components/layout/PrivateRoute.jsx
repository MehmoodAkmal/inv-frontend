import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import SetPasswordPage from '../../pages/auth/SetPasswordPage';

/** True while the person still uses the temporary password they were sent. */
function needsNewPassword(user) {
  return Boolean(user?.mustChangePassword) && user.role !== 'superAdmin';
}

/**
 * Redirects unauthenticated users to /login.
 * Until a new owner replaces their temporary password, every protected route
 * shows the "Set your new password" screen instead of the app.
 */
export default function PrivateRoute() {
  const { isAuthenticated, user } = useAuth();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (needsNewPassword(user)) return <SetPasswordPage />;
  return <Outlet />;
}
