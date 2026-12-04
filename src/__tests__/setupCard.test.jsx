import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import SetupCard from '../pages/home/SetupCard';
import { setLanguage } from '../i18n';
import { getSetupStatus } from '../services/setupService';

let mockUser;
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, permissions: null, permissionsLoading: false, logout: vi.fn() }),
}));
vi.mock('../services/setupService', () => ({ getSetupStatus: vi.fn(), skipSetupStep: vi.fn() }));

const status = (complete, doneKeys = []) => ({
  data: {
    data: {
      complete,
      steps: ['business', 'branches', 'products', 'openingStock', 'team', 'firstSale'].map((key) => ({
        key,
        done: doneKeys.includes(key),
        skipped: false,
      })),
    },
  },
});

const renderWith = (ui) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );

// The user-menu item itself uses showSetupLink (navConfig.test.js); opening a Radix
// menu in jsdom takes ~50 s, so it is checked in the browser instead.
describe('Owner Home setup card', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await act(() => setLanguage('en'));
  });

  it('Owner Home card shows progress and links to the wizard', async () => {
    mockUser = { id: 'o1', role: 'admin' };
    getSetupStatus.mockResolvedValue(status(false, ['business', 'branches', 'products']));
    renderWith(<SetupCard />);
    expect(await screen.findByRole('heading', { name: 'Finish setting up — 3 of 6 done' })).toBeInTheDocument();
    expect(screen.getByText('Next: Opening stock')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continue setup' })).toHaveAttribute('href', '/setup');
  });

  it('Owner Home card is hidden when setup is complete', async () => {
    mockUser = { id: 'o1', role: 'admin' };
    getSetupStatus.mockResolvedValue(status(true));
    const { container } = renderWith(<SetupCard />);
    await vi.waitFor(() => expect(getSetupStatus).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
