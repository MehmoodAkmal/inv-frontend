import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import AppShell from '../navigation/AppShell';
import { setLanguage } from '../i18n';
import { getLedgerStatus } from '../services/ledgerService';

let mockUser;

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, permissions: { sales: { view: true, create: true } }, permissionsLoading: false, logout: vi.fn() }),
}));
vi.mock('../services/branchService', () => ({
  getBranchDirectory: vi.fn(() => Promise.resolve({ data: { data: [] } })),
  getBranches: vi.fn(() => Promise.resolve({ data: { data: [{ _id: 'b1', name: 'Lahore', isActive: true, createdAt: '2024-01-01' }] } })),
  getBranchById: vi.fn(() => Promise.resolve({ data: { data: { _id: 'b1', name: 'Lahore' } } })),
}));
vi.mock('../services/ledgerService', async (importOriginal) => ({ ...(await importOriginal()), getLedgerStatus: vi.fn() }));

const ok = (data) => Promise.resolve({ data: { success: true, data } });
const status = (over) => ok({ started: false, startedAt: null, startDate: null, openingPending: false, ...over });

function renderShell() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/accounts/money']}>
        <AppShell>
          <p>Page content</p>
        </AppShell>
      </MemoryRouter>
    </QueryClientProvider>
  );
}
const menu = () => screen.getByRole('navigation', { name: 'Main menu' });
const hasLink = (name) => Array.from(menu().querySelectorAll('a')).some((a) => a.textContent.trim() === name);

beforeEach(async () => {
  vi.clearAllMocks();
  await act(() => setLanguage('en'));
  mockUser = { id: 'o1', role: 'admin', name: 'Owner' };
});

describe('"Start ledger" in the menu', () => {
  it('is shown to the owner until the ledger starts; the books stay', async () => {
    getLedgerStatus.mockImplementation(() => status({}));
    renderShell();
    await waitFor(() => expect(hasLink('Start ledger')).toBe(true));
    expect(hasLink('Trial balance')).toBe(true);
    expect(hasLink('General ledger')).toBe(true);
  });

  it('is gone once the ledger has started', async () => {
    getLedgerStatus.mockImplementation(() => status({ started: true, startDate: '2026-12-01' }));
    renderShell();
    await waitFor(() => expect(getLedgerStatus).toHaveBeenCalled());
    await waitFor(() => expect(hasLink('Trial balance')).toBe(true));
    expect(hasLink('Start ledger')).toBe(false);
    expect(hasLink('General ledger')).toBe(true);
  });

  it('comes back while the opening is pending (to finish starting)', async () => {
    getLedgerStatus.mockImplementation(() => status({ started: true, openingPending: true }));
    renderShell();
    await waitFor(() => expect(hasLink('Start ledger')).toBe(true));
  });

  it('is not shown while the status is still unknown', async () => {
    getLedgerStatus.mockImplementation(() => new Promise(() => {}));
    renderShell();
    await waitFor(() => expect(hasLink('Money accounts')).toBe(true));
    expect(hasLink('Start ledger')).toBe(false);
  });

  it('is never shown to a manager, who never asks for the status', async () => {
    mockUser = { id: 'm1', role: 'manager', name: 'Manager', branchId: 'b1' };
    getLedgerStatus.mockImplementation(() => status({}));
    renderShell();
    await screen.findByText('Page content');
    expect(hasLink('Start ledger')).toBe(false);
    expect(getLedgerStatus).not.toHaveBeenCalled();
  });
});
