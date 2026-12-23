import { supportWhatsApp } from '../auth/supportContact';
import { useDashboardLink } from './useDashboardLink';

/** True when ContactCta would show a button (a number is set, visitor not signed in). */
export function useContactAvailable() {
  const dashboard = useDashboardLink();
  return !dashboard && Boolean(supportWhatsApp());
}
