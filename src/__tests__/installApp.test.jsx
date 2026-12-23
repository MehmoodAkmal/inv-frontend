import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import '../i18n';
import { AppContent } from '../App';
import { useAuth } from '../context/AuthContext';
import { SaleSyncContext } from '../pages/counter/offline/saleSyncContext';
import InstallAppButton from '../pwa/InstallAppButton';
import { resetInstallPrompt } from '../pwa/installPrompt';
import { browserKind } from '../pwa/useInstallApp';

vi.mock('../context/AuthContext', () => ({ useAuth: vi.fn(), AuthProvider: ({ children }) => children }));
vi.mock('../pages/Login', () => ({ default: () => <p>login page</p> }));
vi.mock('../pages/counter/CounterPage', () => ({ default: () => <p>counter page</p> }));
vi.mock('../pages/home/OwnerHome', () => ({ default: () => <p>owner home</p> }));
vi.mock('../pages/superadmin/PlatformHomePage', () => ({ default: () => <p>platform home</p> }));
vi.mock('../components/layout/DashboardLayout', async () => {
  const { Outlet } = await import('react-router-dom');
  return { default: () => <Outlet /> };
});

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile Safari/604.1',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15',
  chrome: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36',
  firefoxWindows: 'Mozilla/5.0 (Windows NT 10.0; rv:143.0) Gecko/20100101 Firefox/143.0',
  firefoxLinux: 'Mozilla/5.0 (X11; Linux x86_64; rv:143.0) Gecko/20100101 Firefox/143.0',
  facebook: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile [FBAN/FBIOS]',
};

const setUA = (ua) => Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => ua });
const setOnline = (value) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value });
const originalUA = navigator.userAgent;
const originalMatchMedia = window.matchMedia;

beforeEach(() => resetInstallPrompt());
afterEach(() => {
  act(() => resetInstallPrompt());
  setUA(originalUA);
  setOnline(true);
  window.matchMedia = originalMatchMedia;
});

describe('Install app button', () => {
  const show = (sync) =>
    render(
      <SaleSyncContext.Provider value={{ queue: [], others: [], waitingCount: 0, sendNow: vi.fn(), ...sync }}>
        <InstallAppButton />
      </SaleSyncContext.Provider>
    );
  const button = () => screen.queryByRole('button', { name: 'Install app' });

  it('knows the browser', () => {
    const kind = (userAgent, maxTouchPoints = 0) => browserKind({ userAgent, maxTouchPoints });
    expect(kind(UA.iphone)).toBe('ios');
    expect(kind(UA.macSafari)).toBe('macSafari');
    expect(kind(UA.macSafari, 5)).toBe('ios'); // iPad
    expect(kind(UA.chrome)).toBe('chromiumManual');
    expect(kind(UA.firefoxWindows)).toBe('firefoxWindows');
    expect(kind(UA.firefoxLinux)).toBe('unsupported');
    expect(kind(UA.facebook)).toBe('inApp');
  });

  it('opens the browser install dialog with one click, then hides', async () => {
    const user = userEvent.setup();
    setUA(UA.chrome);
    show();
    const event = new Event('beforeinstallprompt', { cancelable: true });
    event.prompt = vi.fn().mockResolvedValue();
    act(() => void window.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true);
    await user.click(button());
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => void window.dispatchEvent(new Event('appinstalled')));
    expect(button()).toBeNull();
  });

  it('is hidden inside the installed app', () => {
    window.matchMedia = (query) => ({ ...originalMatchMedia(query), matches: query === '(display-mode: standalone)' });
    show();
    expect(button()).toBeNull();
  });

  it('shows the iPhone steps and says to sign in again', async () => {
    const user = userEvent.setup();
    setUA(UA.iphone);
    show();
    await user.click(button());
    expect(screen.getByRole('dialog')).toHaveTextContent('Add to Home Screen');
    expect(screen.getByRole('dialog')).toHaveTextContent('sign in again');
  });

  it('holds back the steps on iPhone while sales wait to be sent', async () => {
    const user = userEvent.setup();
    const sendNow = vi.fn();
    setUA(UA.iphone);
    show({ queue: [{}], others: [{}], waitingCount: 1, sendNow });
    await user.click(button());
    expect(screen.getByRole('alert')).toHaveTextContent('2 sales are still waiting');
    expect(screen.queryByRole('list')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Send now' }));
    expect(sendNow).toHaveBeenCalled();
  });

  it('does not hold back browsers that share their data with the app', async () => {
    const user = userEvent.setup();
    setUA(UA.chrome);
    show({ queue: [{}], waitingCount: 1 });
    await user.click(button());
    expect(screen.getByRole('list')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('/app, where the installed app opens', () => {
  const open = async (user) => {
    useAuth.mockReturnValue({ user, isAuthenticated: Boolean(user), permissions: {}, permissionsLoading: false });
    render(
      <MemoryRouter initialEntries={['/app']}>
        <AppContent />
      </MemoryRouter>
    );
  };

  it.each([
    ['owner', 'admin', 'owner home'],
    ['manager', 'manager', 'owner home'],
    ['cashier', 'cashier', 'counter page'],
    ['super admin', 'superAdmin', 'platform home'],
  ])('%s', async (_name, role, page) => {
    await open({ id: '1', role });
    expect(await screen.findByText(page)).toBeInTheDocument();
  });

  it('signed out goes to sign in', async () => {
    await open(null);
    expect(await screen.findByText('login page')).toBeInTheDocument();
  });

  it('without internet goes to the Counter', async () => {
    setOnline(false);
    await open({ id: '1', role: 'admin' });
    expect(await screen.findByText('counter page')).toBeInTheDocument();
  });
});
