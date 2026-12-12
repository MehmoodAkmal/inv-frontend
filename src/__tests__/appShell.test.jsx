import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { render, screen, within, act, fireEvent } from '@testing-library/react';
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
  getBranchDirectory: vi.fn(() => Promise.resolve({ data: { data: [] } })),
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
    // Rail: one entry per section; Home (a single page) is a direct link
    expect(within(nav).getByRole('link', { name: 'Home' })).toBeInTheDocument();
    for (const section of ['Stock', 'Money', 'Reports', 'Settings']) {
      expect(within(nav).getByRole('button', { name: section })).toHaveAttribute('aria-expanded', 'false');
    }
    // Panel follows the current page (/sales -> Sell)
    expect(within(nav).getByRole('button', { name: 'Sell' })).toHaveAttribute('aria-expanded', 'true');
    expect(within(nav).getByRole('heading', { name: 'Sell' })).toBeInTheDocument();
    for (const label of ['Counter (POS)', 'Customers', 'Receive payment', 'Customer dues']) {
      expect(within(nav).getByRole('link', { name: label })).toBeInTheDocument();
    }
    expect(within(nav).getByRole('link', { name: 'Sales' })).toHaveAttribute('aria-current', 'page');

    // Opening another section shows its pages without leaving the current one
    fireEvent.click(within(nav).getByRole('button', { name: 'Stock' }));
    expect(within(nav).getByRole('link', { name: 'Stock in' })).toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: 'Customer dues' })).not.toBeInTheDocument();
    fireEvent.click(within(nav).getByRole('button', { name: 'Settings' }));
    expect(within(nav).getByRole('link', { name: 'Access rights' })).toBeInTheDocument();

    // Owners pick "All branches" or one branch in the top bar (once branches load)
    expect(await screen.findByRole('combobox', { name: 'Choose branch' })).toHaveTextContent('All branches');
    expect(screen.queryByTestId('branch-label')).not.toBeInTheDocument();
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
    const names = within(nav)
      .getAllByRole('link')
      .map((a) => a.getAttribute('aria-label') || a.textContent);
    // Stock has one allowed page, so the rail links straight to it
    expect(names).toEqual(['Stock levels', 'Counter (POS)', 'Sales']);
    expect(within(nav).queryByRole('button', { name: 'Settings' })).not.toBeInTheDocument();
    expect(within(nav).queryByRole('button', { name: 'Money' })).not.toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: 'Home' })).not.toBeInTheDocument();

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
    expect(screen.getByRole('combobox', { name: 'برانچ منتخب کریں' })).toHaveTextContent('تمام برانچیں');
  });
});
