import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { render, screen, within, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AppShell from '../navigation/AppShell';
import i18n, { setLanguage } from '../i18n';

let mockUser;
let mockPermissions;

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    permissions: mockPermissions,
    permissionsLoading: false,
    logout: vi.fn(),
  }),
}));

vi.mock('../services/branchService', () => ({
  getBranches: vi.fn(() =>
    Promise.resolve({
      data: {
        data: [
          { _id: 'b1', name: 'Lahore', isActive: true, createdAt: '2024-01-01' },
          { _id: 'b2', name: 'Multan', isActive: true, createdAt: '2024-02-01' },
        ],
      },
    })
  ),
  getBranchById: vi.fn(() => Promise.resolve({ data: { data: { _id: 'b1', name: 'Lahore' } } })),
}));

const renderShell = () =>
  render(
    <MemoryRouter initialEntries={['/sales']}>
      <AppShell>
        <p>Page content</p>
      </AppShell>
    </MemoryRouter>
  );

const mainNav = () => screen.getByRole('navigation', { name: 'Main menu' });

describe('AppShell (new design)', () => {
  beforeEach(async () => {
    await act(() => setLanguage('en'));
  });

  afterAll(async () => {
    await act(() => setLanguage('en'));
  });

  it('renders the full owner menu, branch label and top bar controls', async () => {
    mockUser = { id: 'u1', firstName: 'Akmal', role: 'admin', organizationId: 'o1' };
    mockPermissions = null;
    renderShell();

    expect(screen.getByText('Page content')).toBeInTheDocument();
    const nav = mainNav();
    for (const section of ['Sell', 'Stock', 'Money', 'Reports', 'Settings']) {
      expect(within(nav).getByRole('heading', { name: section })).toBeInTheDocument();
    }
    for (const label of ['Home', 'Counter (POS)', 'Stock in', 'Customer dues', 'Branch results', 'Access rights']) {
      expect(within(nav).getByRole('link', { name: label })).toBeInTheDocument();
    }
    expect(within(nav).getByRole('link', { name: 'Sales' })).toHaveAttribute('aria-current', 'page');

    // Picker is hidden until pages read the selection (OWNER_BRANCH_PICKER_ENABLED)
    expect(screen.queryByRole('combobox', { name: 'Choose branch' })).not.toBeInTheDocument();
    expect(screen.getByTestId('branch-label')).toHaveTextContent('All branches');
    expect(screen.getByRole('button', { name: 'Switch to Urdu' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /dark mode|light mode/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Your account' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open menu' })).toBeInTheDocument();
  });

  it('shows a cashier only the items their permissions allow, and their branch name', async () => {
    mockUser = {
      id: 'u3',
      firstName: 'Sara',
      role: 'cashier',
      branchId: { _id: 'b2', name: 'Multan' },
    };
    mockPermissions = { sales: { view: true, create: true }, stock: { view: true } };
    renderShell();

    const nav = mainNav();
    const links = within(nav).getAllByRole('link').map((a) => a.textContent);
    expect(links).toEqual(['Counter (POS)', 'Sales', 'Stock levels']);
    expect(within(nav).queryByRole('heading', { name: 'Settings' })).not.toBeInTheDocument();
    expect(within(nav).queryByRole('heading', { name: 'Money' })).not.toBeInTheDocument();

    expect(screen.queryByRole('combobox', { name: 'Choose branch' })).not.toBeInTheDocument();
    expect(screen.getByTestId('branch-label')).toHaveTextContent('Multan');
  });

  it('switches to Urdu and right-to-left', async () => {
    mockUser = { id: 'u1', firstName: 'Akmal', role: 'admin' };
    mockPermissions = null;
    renderShell();
    await act(() => setLanguage('ur'));

    expect(i18n.language).toBe('ur');
    expect(document.documentElement).toHaveAttribute('dir', 'rtl');
    expect(document.documentElement).toHaveAttribute('lang', 'ur');
    expect(window.localStorage.getItem('language')).toBe('ur');
    expect(within(screen.getByRole('navigation', { name: 'مرکزی مینو' })).getByRole('link', { name: 'گاہکوں کا ادھار' })).toBeInTheDocument();
    expect(screen.getByTestId('branch-label')).toHaveTextContent('تمام برانچیں');
  });
});
