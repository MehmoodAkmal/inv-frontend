import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { setLanguage } from '../i18n';
import CounterTopBar from '../pages/counter/parts/CounterTopBar';

let mockUser = { role: 'admin', firstName: 'Umain' };

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, permissions: {}, logout: () => {} }),
}));
vi.mock('../pages/counter/offline/saleSyncContext', () => ({
  useSaleSync: () => ({ waitingCount: 0, attentionCount: 0, syncing: false, sendNow: async () => ({}) }),
}));
vi.mock('../pages/counter/offline/connectivity', () => ({ useOnline: () => true }));
vi.mock('../pages/counter/useCounterBranch', () => ({
  useCounterBranch: () => ({ isOwner: false, branchId: 'b1', branchName: 'Main Branch', branches: [], choose: () => {} }),
}));
vi.mock('../pages/counter/parts/WaitingDialog', () => ({ default: () => null }));

const renderBar = () =>
  render(
    <MemoryRouter initialEntries={['/pos']}>
      <CounterTopBar />
    </MemoryRouter>
  );

beforeEach(async () => {
  await act(() => setLanguage('en'));
});

describe('Counter top bar', () => {
  it('has a one-tap Main menu link back to the app for owners and managers', () => {
    for (const role of ['admin', 'manager']) {
      mockUser = { role, firstName: 'Umain' };
      const { unmount } = renderBar();
      const link = screen.getByRole('link', { name: 'Back to main menu' });
      expect(link).toHaveAttribute('href', '/dashboard');
      unmount();
    }
  });

  it('has no Main menu link for cashiers, who only work at the Counter', () => {
    mockUser = { role: 'cashier', firstName: 'Bilal' };
    renderBar();
    expect(screen.queryByTestId('counter-main-menu')).toBeNull();
  });
});
