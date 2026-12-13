import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { setLanguage } from '../i18n';
import DashboardLayout from '../components/layout/DashboardLayout';
import UserMenu from '../navigation/UserMenu';

// The account menu rendered open and inline: an open Radix menu makes jsdom very slow
vi.mock('@radix-ui/react-dropdown-menu', () => {
  const Pass = ({ children }) => <>{children}</>;
  return {
    Root: Pass,
    Portal: Pass,
    Group: Pass,
    Trigger: ({ children, 'aria-label': label }) => (
      <button type="button" aria-label={label}>
        {children}
      </button>
    ),
    Content: ({ children }) => <div data-testid="user-menu">{children}</div>,
    Item: ({ children, onSelect }) => (
      <button type="button" onClick={onSelect}>
        {children}
      </button>
    ),
    Separator: () => null,
  };
});

let mockUser;
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, permissions: {}, permissionsLoading: false, logout: vi.fn() }),
}));

vi.mock('../services/branchService', () => ({
  getBranchDirectory: vi.fn(() => Promise.resolve({ data: { data: [] } })),
  getBranches: vi.fn(() => Promise.resolve({ data: { data: [] } })),
  getBranchById: vi.fn(() => Promise.resolve({ data: { data: null } })),
}));

beforeEach(async () => {
  window.localStorage.clear();
  await act(() => setLanguage('en'));
});

describe('No "Use old design" switch', () => {
  it.each([
    ['admin', { branchId: null }],
    ['manager', { branchId: 'b1' }],
    ['cashier', { branchId: 'b1' }],
  ])('the %s account menu has no "Use old design"', async (role, extra) => {
    mockUser = { id: `u-${role}`, firstName: 'Ali', role, organizationId: 'o1', ...extra };
    render(
      <MemoryRouter>
        <UserMenu />
      </MemoryRouter>
    );
    const menu = screen.getByTestId('user-menu');
    expect(menu).toHaveTextContent('Account settings');
    expect(menu).toHaveTextContent('Sign out');
    expect(menu).not.toHaveTextContent('Use old design');
    expect(menu).not.toHaveTextContent('Use new design');

    await act(() => setLanguage('ur'));
    expect(screen.getByTestId('user-menu')).not.toHaveTextContent('پرانا ڈیزائن');
  });

  it('has no "Open counter (POS)": the Counter opens from the top-bar "New sale"', async () => {
    mockUser = { id: 'u-admin', firstName: 'Ali', role: 'admin', organizationId: 'o1', branchId: null };
    render(
      <MemoryRouter>
        <UserMenu />
      </MemoryRouter>
    );
    expect(screen.getByTestId('user-menu')).not.toHaveTextContent('Open counter');
    await act(() => setLanguage('ur'));
    expect(screen.getByTestId('user-menu')).not.toHaveTextContent('کاؤنٹر (POS) کھولیں');
  });

  it('shows the new shell even when an old browser still has ui-design=old saved', () => {
    window.localStorage.setItem('ui-design', 'old');
    window.localStorage.setItem('sidebar-collapsed', 'true');
    mockUser = { id: 'u1', firstName: 'Akmal', role: 'admin', organizationId: 'o1' };
    render(
      <MemoryRouter initialEntries={['/sales']}>
        <Routes>
          <Route element={<DashboardLayout />}>
            <Route
              path="/sales"
              element={
                // An older page that still wraps itself: no second shell inside
                <DashboardLayout>
                  <p>Sales page</p>
                </DashboardLayout>
              }
            />
          </Route>
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText('Sales page')).toBeInTheDocument();
    expect(screen.getAllByRole('navigation', { name: 'Main menu' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Your account' })).toHaveLength(1);
  });
});
