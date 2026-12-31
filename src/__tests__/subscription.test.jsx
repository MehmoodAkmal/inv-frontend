import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { setLanguage } from '../i18n';
import { AuthProvider, useAuth } from '../context/AuthContext';
import PrivateRoute from '../components/layout/PrivateRoute';
import Login from '../pages/Login';
import api, { blockedInfo } from '../services/api';
import { SaleSyncContext } from '../pages/counter/offline/saleSyncContext';
import SubscriptionBanner from '../navigation/SubscriptionBanner';
import { bannerFor } from '../navigation/useSubscription';
import { supportWhatsApp } from '../pages/auth/supportContact';

// Plan ended / suspended: the API client's event, the page shown instead of the
// app (owner, staff, suspended; trial vs paid), "Check again", the staff's
// waiting offline sales, and the reminder banners.

const svc = vi.hoisted(() => ({
  getSubscription: vi.fn(),
  changePassword: vi.fn(),
  login: vi.fn(),
  getMyPermissions: vi.fn(),
}));
vi.mock('../services/accountService', () => ({
  getSubscription: svc.getSubscription,
  changePassword: svc.changePassword,
}));
vi.mock('../services/authService', () => ({ login: svc.login }));
vi.mock('../services/permissionService', () => ({ getMyPermissions: svc.getMyPermissions }));

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast, Toaster: () => null }));

const OWNER = { id: 'o1', firstName: 'Sana', role: 'admin', organizationId: 'org1' };
const CASHIER = { id: 'c1', firstName: 'Bilal', role: 'cashier', organizationId: 'org1' };

function signIn(user) {
  localStorage.setItem('token', 'jwt-1');
  localStorage.setItem('user', JSON.stringify(user));
}

/** A failed request as axios makes it, run through the real API client. */
function fail(status, data, url = '/branches') {
  const adapter = (config) =>
    Promise.reject(new AxiosError('Request failed', 'ERR_BAD_REQUEST', config, null, { status, data, headers: {}, config }));
  return api.get(url, { adapter }).catch((e) => e);
}

const EXPIRED = (type = 'paid') => ({
  success: false,
  code: 'SUBSCRIPTION_EXPIRED',
  message: 'Your Smart Counter POS plan has ended. Please renew to continue.',
  type,
  paidUntil: '2026-12-01',
  graceEndsOn: '2026-12-04',
});
const SUSPENDED = {
  success: false,
  code: 'ORG_SUSPENDED',
  message: 'Your organization has been suspended. Please contact support.',
};

function Probe() {
  const { blocked } = useAuth();
  return <output data-testid="blocked">{blocked ? blocked.code : 'none'}</output>;
}

function renderApp({ path = '/dashboard', waitingCount = 0, qc = new QueryClient() } = {}) {
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <SaleSyncContext.Provider value={{ queue: [], others: [], waitingCount, attentionCount: 0 }}>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route element={<PrivateRoute />}>
                <Route path="/dashboard" element={<div data-testid="dashboard">Owner Home</div>} />
                <Route path="/pos" element={<div data-testid="counter">Counter</div>} />
                <Route path="/superadmin" element={<div data-testid="superadmin">Platform</div>} />
              </Route>
            </Routes>
            <Probe />
          </MemoryRouter>
        </SaleSyncContext.Provider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

beforeEach(async () => {
  vi.clearAllMocks();
  localStorage.clear();
  svc.getMyPermissions.mockResolvedValue({ data: { data: { permissions: {} } } });
  await act(() => setLanguage('en'));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await act(() => setLanguage('en'));
});

describe('API client: blocked organization', () => {
  it('fires subscription:blocked on a 403 SUBSCRIPTION_EXPIRED while signed in, and keeps the token', async () => {
    signIn(CASHIER);
    const listener = vi.fn();
    window.addEventListener('subscription:blocked', listener);
    await fail(403, EXPIRED('trial'));
    window.removeEventListener('subscription:blocked', listener);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0][0].detail).toEqual({
      code: 'SUBSCRIPTION_EXPIRED',
      type: 'trial',
      paidUntil: '2026-12-01',
      graceEndsOn: '2026-12-04',
    });
    // Kept: offline sales from before the end still sync with it
    expect(localStorage.getItem('token')).toBe('jwt-1');
    expect(localStorage.getItem('user')).not.toBeNull();
  });

  it('fires it for ORG_SUSPENDED too', async () => {
    signIn(OWNER);
    const listener = vi.fn();
    window.addEventListener('subscription:blocked', listener);
    await fail(403, SUSPENDED);
    window.removeEventListener('subscription:blocked', listener);
    expect(listener.mock.calls[0][0].detail.code).toBe('ORG_SUSPENDED');
    expect(localStorage.getItem('token')).toBe('jwt-1');
  });

  it('stays quiet without a session, for the sign in request, and for other 403s', async () => {
    const listener = vi.fn();
    window.addEventListener('subscription:blocked', listener);
    await fail(403, EXPIRED()); // no token
    signIn(OWNER);
    await fail(403, EXPIRED(), '/login');
    await fail(403, { success: false, message: 'You do not have permission' });
    await fail(400, { success: false, code: 'SUBSCRIPTION_EXPIRED' });
    window.removeEventListener('subscription:blocked', listener);
    expect(listener).not.toHaveBeenCalled();
  });

  it('reads the blocked details from an error', () => {
    expect(blockedInfo({ response: { status: 403, data: SUSPENDED }, config: { url: '/sales' } })).toEqual({
      code: 'ORG_SUSPENDED',
      type: null,
      paidUntil: null,
      graceEndsOn: null,
    });
    expect(blockedInfo({ response: { status: 500, data: SUSPENDED } })).toBeNull();
    expect(blockedInfo(null)).toBeNull();
  });
});

describe('Plan ended page', () => {
  it('replaces the app for the owner after a 403, with the paid wording, date, support and Check again', async () => {
    signIn(OWNER);
    renderApp();
    expect(screen.getByTestId('dashboard')).toBeInTheDocument();
    await act(() => fail(403, EXPIRED('paid')));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your Smart Counter POS plan has ended' })).toBeInTheDocument();
    expect(screen.queryByTestId('dashboard')).toBeNull();
    expect(screen.getByText('It ended on 1 Dec 2026.')).toBeInTheDocument();
    expect(screen.getByText(/Renew your plan to keep using Smart Counter POS/)).toBeInTheDocument();
    expect(screen.getByTestId('support-contact')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check again' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });

  it('uses the free trial wording for a trial', async () => {
    signIn(OWNER);
    renderApp();
    await act(() => fail(403, EXPIRED('trial')));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your free trial has ended' })).toBeInTheDocument();
  });

  it('shows the suspended text', async () => {
    signIn(OWNER);
    renderApp();
    await act(() => fail(403, SUSPENDED));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your account is paused' })).toBeInTheDocument();
    expect(screen.getByText('Your organization has been suspended. Please contact support.')).toBeInTheDocument();
  });

  it('never blocks the Super Admin', async () => {
    signIn({ id: 's1', role: 'superAdmin' });
    renderApp({ path: '/superadmin' });
    await act(() => fail(403, EXPIRED()));
    expect(screen.getByTestId('superadmin')).toBeInTheDocument();
  });

  it('opens for an owner whose sign in says blocked', async () => {
    svc.login.mockResolvedValueOnce({
      data: {
        token: 'jwt-2',
        user: {
          ...OWNER,
          subscription: { type: 'trial', status: 'expired', paidUntil: '2026-12-01', graceEndsOn: '2026-12-04', blocked: true },
        },
      },
    });
    renderApp({ path: '/login' });
    fireEvent.change(document.getElementById('email'), { target: { value: 'sana@shop.pk' } });
    fireEvent.change(document.getElementById('password'), { target: { value: 'secret1' } });
    fireEvent.click(document.querySelector('form button[type="submit"]'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your free trial has ended' })).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('Check again opens the app once the plan is renewed', async () => {
    signIn(OWNER);
    renderApp();
    await act(() => fail(403, EXPIRED()));
    svc.getSubscription.mockResolvedValueOnce({
      data: { success: true, data: { type: 'paid', status: 'active', paidUntil: '2027-01-31', blocked: false } },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Check again' }));
    expect(await screen.findByTestId('dashboard')).toBeInTheDocument();
    expect(screen.getByTestId('blocked')).toHaveTextContent('none');
  });

  it('Check again says so when the plan is still not renewed', async () => {
    signIn(OWNER);
    renderApp();
    await act(() => fail(403, EXPIRED()));
    svc.getSubscription.mockResolvedValueOnce({
      data: { success: true, data: { type: 'paid', status: 'expired', paidUntil: '2026-12-01', blocked: true } },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Check again' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The plan is not renewed yet.');
    expect(screen.queryByTestId('dashboard')).toBeNull();

    // Staff get a 403 for the check itself
    svc.getSubscription.mockRejectedValueOnce({ response: { status: 403, data: EXPIRED() }, config: { url: '/account/subscription' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    await waitFor(() => expect(svc.getSubscription).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('alert')).toHaveTextContent('The plan is not renewed yet.');
  });

  it('sign out clears it and goes to the sign in page', async () => {
    signIn(OWNER);
    renderApp();
    await act(() => fail(403, EXPIRED()));
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByTestId('blocked')).toHaveTextContent('none');
    expect(localStorage.getItem('token')).toBeNull();
  });

  it('shows the page in Urdu', async () => {
    signIn(OWNER);
    renderApp();
    await act(() => setLanguage('ur'));
    await act(() => fail(403, EXPIRED('trial')));
    expect(await screen.findByRole('heading', { level: 1, name: 'آپ کی مفت آزمائش ختم ہو گئی ہے' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'دوبارہ چیک کریں' })).toBeInTheDocument();
  });
});

describe('Plan ended page: staff', () => {
  it('asks staff to get the owner to renew, with no support contact', async () => {
    signIn(CASHIER);
    renderApp({ path: '/pos' });
    await act(() => fail(403, EXPIRED()));
    expect(await screen.findByText('Ask the shop owner to renew the plan. Your data is safe.')).toBeInTheDocument();
    expect(screen.queryByTestId('support-contact')).toBeNull();
    expect(screen.queryByTestId('blocked-waiting')).toBeNull();
  });

  it('shows sales still sending and asks before signing out while there are any', async () => {
    signIn(CASHIER);
    renderApp({ path: '/pos', waitingCount: 2 });
    await act(() => fail(403, EXPIRED()));
    expect(await screen.findByTestId('blocked-waiting')).toHaveTextContent(
      '2 sales are still sending. Keep this page open until they are sent.'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(screen.getByRole('heading', { name: 'Sign out with sales not sent?' })).toBeInTheDocument();
    expect(screen.getByText(/2 sales are not sent yet/)).toBeInTheDocument();
    expect(localStorage.getItem('token')).toBe('jwt-1');

    fireEvent.click(screen.getByRole('button', { name: 'Sign out anyway' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expect(localStorage.getItem('token')).toBeNull();
  });

  it('signs out at once when nothing is waiting', async () => {
    signIn(CASHIER);
    renderApp({ path: '/pos', waitingCount: 0 });
    await act(() => fail(403, EXPIRED()));
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
  });
});

describe('Support contact', () => {
  it('builds a wa.me link with the country code, or nothing for a partial number', () => {
    const href = (raw) => supportWhatsApp(raw)?.href ?? null;
    expect(href('0300 1234567')).toBe('https://wa.me/923001234567');
    expect(href('0092 300 1234567')).toBe('https://wa.me/923001234567');
    expect(href('+92 (300) 123-4567')).toBe('https://wa.me/923001234567');
    expect(href('1234567')).toBeNull();
    expect(href('300 1234567')).toBeNull();
    expect(href('1234567890123456')).toBeNull();
    expect(href('  ')).toBeNull();
    expect(href(undefined)).toBeNull();
  });

  it('links to WhatsApp when VITE_SUPPORT_WHATSAPP is set', async () => {
    vi.stubEnv('VITE_SUPPORT_WHATSAPP', '+92 300 1234567');
    expect(supportWhatsApp()).toEqual({ number: '+92 300 1234567', href: 'https://wa.me/923001234567' });
    signIn(OWNER);
    renderApp();
    await act(() => fail(403, EXPIRED()));
    const link = await screen.findByRole('link', { name: /WhatsApp/ });
    expect(link).toHaveAttribute('href', 'https://wa.me/923001234567');
    expect(link).toHaveTextContent('+92 300 1234567');
  });

  it('says it in plain text when the number is not set', async () => {
    vi.stubEnv('VITE_SUPPORT_WHATSAPP', '');
    expect(supportWhatsApp()).toBeNull();
    signIn(OWNER);
    renderApp();
    await act(() => fail(403, EXPIRED()));
    expect(await screen.findByText('Contact the Smart Counter POS team to renew.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /WhatsApp/ })).toBeNull();
  });
});

describe('Subscription banner', () => {
  const grace = (type) => ({
    type,
    status: 'grace',
    paidUntil: '2026-12-14',
    graceEndsOn: '2026-12-17',
    graceDaysLeft: 2,
    daysLeft: -2,
    blocked: false,
  });
  const dueSoon = (type, daysLeft = 3) => ({ type, status: 'due_soon', paidUntil: '2026-12-19', daysLeft, blocked: false });

  it('decides who sees what', () => {
    expect(bannerFor(grace('paid'), 'cashier')).toMatchObject({ tone: 'danger', key: 'subscription.banner.gracePaid' });
    expect(bannerFor(grace('trial'), 'manager')).toMatchObject({ key: 'subscription.banner.graceTrial' });
    expect(bannerFor(grace('paid'), 'admin')).toMatchObject({ action: 'subscription.banner.ownerAction' });
    expect(bannerFor(dueSoon('paid'), 'admin')).toMatchObject({ tone: 'warning', key: 'subscription.banner.dueSoonPaid' });
    expect(bannerFor(dueSoon('trial', 0), 'admin')).toMatchObject({ key: 'subscription.banner.dueSoonTrialToday' });
    expect(bannerFor(dueSoon('paid'), 'cashier')).toBeNull();
    expect(bannerFor(dueSoon('paid'), 'manager')).toBeNull();
    for (const status of ['active', 'no_date', 'unlimited', 'expired']) {
      expect(bannerFor({ type: 'paid', status }, 'admin')).toBeNull();
    }
    expect(bannerFor(grace('paid'), 'superAdmin')).toBeNull();
    expect(bannerFor(null, 'admin')).toBeNull();
  });

  function renderBanner(user, summary) {
    signIn({ ...user, subscription: summary, subscriptionCheckedAt: Date.now() });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <SubscriptionBanner />
        </AuthProvider>
      </QueryClientProvider>
    );
  }

  it('shows grace days to staff, in red, with the paid wording', () => {
    renderBanner(CASHIER, grace('paid'));
    const banner = screen.getByTestId('subscription-banner');
    expect(banner).toHaveAttribute('data-tone', 'danger');
    expect(banner).toHaveTextContent(
      'Your Smart Counter POS plan ended on 14 Dec 2026. The app stops working after 17 Dec 2026 (2 days left).'
    );
    expect(banner).toHaveTextContent('Ask the shop owner to renew.');
    expect(svc.getSubscription).not.toHaveBeenCalled(); // fresh copy from sign in
  });

  it('shows the trial wording to the owner', () => {
    renderBanner(OWNER, grace('trial'));
    expect(screen.getByTestId('subscription-banner')).toHaveTextContent('Your free trial ended on 14 Dec 2026.');
    expect(screen.getByTestId('subscription-banner')).toHaveTextContent('Contact Smart Counter POS to renew.');
  });

  it('shows "ends soon" to the owner only', () => {
    const { unmount } = renderBanner(OWNER, dueSoon('trial'));
    expect(screen.getByTestId('subscription-banner')).toHaveTextContent(
      'Your free trial ends in 3 days, on 19 Dec 2026.'
    );
    unmount();
    localStorage.clear();
    renderBanner(CASHIER, dueSoon('trial'));
    expect(screen.queryByTestId('subscription-banner')).toBeNull();
  });

  it('shows nothing for unlimited, active and no date', () => {
    for (const status of ['unlimited', 'active', 'no_date']) {
      const { unmount } = renderBanner(OWNER, { type: status === 'unlimited' ? 'unlimited' : 'paid', status, blocked: false });
      expect(screen.queryByTestId('subscription-banner')).toBeNull();
      unmount();
      localStorage.clear();
    }
  });

  it('never shows or asks anything for the Super Admin', () => {
    renderBanner({ id: 's1', role: 'superAdmin' }, undefined);
    expect(screen.queryByTestId('subscription-banner')).toBeNull();
    expect(svc.getSubscription).not.toHaveBeenCalled();
  });

  it('loads the summary when the sign in copy is old', async () => {
    svc.getSubscription.mockResolvedValueOnce({ data: { success: true, data: dueSoon('paid', 1) } });
    signIn({ ...OWNER, subscription: { type: 'paid', status: 'active' }, subscriptionCheckedAt: 0 });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AuthProvider>
          <SubscriptionBanner />
        </AuthProvider>
      </QueryClientProvider>
    );
    expect(await screen.findByTestId('subscription-banner')).toHaveTextContent(
      'Your Smart Counter POS plan ends in 1 day, on 19 Dec 2026.'
    );
  });

  it('is in Urdu too', async () => {
    await act(() => setLanguage('ur'));
    renderBanner(CASHIER, grace('trial'));
    expect(screen.getByTestId('subscription-banner')).toHaveTextContent('آپ کی مفت آزمائش');
    expect(screen.getByTestId('subscription-banner')).toHaveTextContent('دکان کے مالک سے تجدید کروائیں۔');
  });
});
