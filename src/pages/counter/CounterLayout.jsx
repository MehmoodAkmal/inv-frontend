import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import '../../i18n';
import DirectionProvider from '../../i18n/DirectionProvider';
import BranchSelectionProvider from '../../navigation/BranchSelectionProvider';
import SubscriptionBanner from '../../navigation/SubscriptionBanner';
import CounterTopBar from './parts/CounterTopBar';
import UpdateBanner from '../../pwa/UpdateBanner';

/**
 * Full-screen Counter (new design): no side menu, just the counter top bar and
 * the page. Uses the whole screen height so nothing scrolls but the lists.
 */
export default function CounterLayout({ children }) {
  const navigate = useNavigate();

  useEffect(() => {
    const onLogout = () => navigate('/login');
    window.addEventListener('auth:logout', onLogout);
    return () => window.removeEventListener('auth:logout', onLogout);
  }, [navigate]);

  return (
    <DirectionProvider>
      <BranchSelectionProvider>
        <div className="flex h-dvh flex-col overflow-hidden bg-surface font-sans text-fg antialiased" data-testid="counter-layout">
          <CounterTopBar />
          <UpdateBanner />
          <SubscriptionBanner />
          <main className="flex min-h-0 flex-1 flex-col">{children}</main>
        </div>
      </BranchSelectionProvider>
    </DirectionProvider>
  );
}
