import { useAuth } from '../../context/AuthContext';

/** Where "Go to dashboard" leads for each role. */
export function dashboardPathFor(user) {
  if (user?.role === 'superAdmin') return '/superadmin';
  if (user?.role === 'cashier') return '/pos';
  return '/dashboard';
}

/** The signed-in person's start page, or null for visitors. */
export function useDashboardLink() {
  const { user } = useAuth();
  return user ? dashboardPathFor(user) : null;
}
