import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { render, screen, within, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AppShell from '../navigation/AppShell';
import i18n, { setLanguage } from '../i18n';
import { getBranchDirectory, getBranches } from '../services/branchService';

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
    // One entry per section; Home (a single page) is a direct link
    expect(within(nav).getByRole('link', { name: 'Home' })).toBeInTheDocument();
    for (const section of ['Stock', 'Money', 'Reports', 'Settings']) {
      expect(within(nav).getByRole('button', { name: section })).toHaveAttribute('aria-expanded', 'false');
    }
    // The section of the current page is open (/sales -> Sell)
    expect(within(nav).getByRole('button', { name: 'Sell' })).toHaveAttribute('aria-expanded', 'true');
    for (const label of ['Customers', 'Receive payment', 'Money to receive']) {
      expect(within(nav).getByRole('link', { name: label })).toBeInTheDocument();
    }
    // The Counter opens from the top-bar "New sale", not the menu
    expect(within(nav).queryByRole('link', { name: 'Counter (POS)' })).not.toBeInTheDocument();
    expect(screen.getByTestId('topbar-new-sale')).toHaveAttribute('href', '/pos');
    expect(within(nav).getByRole('link', { name: 'Sales' })).toHaveAttribute('aria-current', 'page');

    // Opening another section shows its pages without leaving the current one
    fireEvent.click(within(nav).getByRole('button', { name: 'Stock' }));
    expect(within(nav).getByRole('link', { name: 'Stock in' })).toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: 'Money to receive' })).not.toBeInTheDocument();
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
      .map((a) => a.textContent);
    // Sell and Stock each have one allowed page, so the menu links straight to them
    expect(names).toEqual(['Sales', 'Stock levels']);
    expect(screen.getByTestId('topbar-new-sale')).toHaveAttribute('href', '/pos');
    expect(within(nav).queryByRole('button', { name: 'Settings' })).not.toBeInTheDocument();
    expect(within(nav).queryByRole('button', { name: 'Money' })).not.toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: 'Home' })).not.toBeInTheDocument();

    expect(screen.queryByRole('combobox', { name: 'Choose branch' })).not.toBeInTheDocument();
    expect(screen.getByTestId('branch-label')).toHaveTextContent('Multan');
  });

  it('keeps hidden text inside the scrolling part, so the window gets no second scrollbar', async () => {
    renderAt('/stock');
    // sr-only text is absolute: it belongs to the nearest positioned parent, which must be the part that scrolls
    expect(document.getElementById('main-content')).toHaveClass('relative', 'overflow-y-auto');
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
    expect(within(screen.getByRole('navigation', { name: 'مرکزی مینو' })).getByRole('link', { name: 'لینے والے پیسے' })).toBeInTheDocument();
    expect(await screen.findByRole('combobox', { name: 'برانچ منتخب کریں' })).toHaveTextContent('تمام برانچیں');
    expect(screen.getByRole('link', { name: 'نئی سیل' })).toHaveAttribute('href', '/pos');
  });
});

describe('Top-bar "New sale" button', () => {
  beforeEach(async () => {
    await act(() => setLanguage('en'));
  });

  it('opens the Counter for a manager with sales.create', () => {
    mockUser = { id: 'u2', firstName: 'Bilal', role: 'manager', branchId: { _id: 'b1', name: 'Lahore' } };
    mockPermissions = { sales: { create: true } };
    renderShell();
    expect(screen.getByTestId('topbar-new-sale')).toHaveAttribute('href', '/pos');
  });

  it('is hidden for a manager who can only view sales', () => {
    mockUser = { id: 'u2', firstName: 'Bilal', role: 'manager', branchId: { _id: 'b1', name: 'Lahore' } };
    mockPermissions = { sales: { view: true } };
    renderShell();
    expect(screen.queryByTestId('topbar-new-sale')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New sale' })).not.toBeInTheDocument();
  });

  it('is named "New sale" and shows only the icon on phones', () => {
    mockUser = { id: 'u1', firstName: 'Akmal', role: 'admin' };
    mockPermissions = null;
    renderShell();
    const link = screen.getByRole('link', { name: 'New sale' });
    expect(link).toHaveAttribute('data-testid', 'topbar-new-sale');
    const label = within(link).getByText('New sale');
    expect(label).toHaveClass('sr-only', 'sm:not-sr-only');
  });
});

const branch = (id, name, isActive = true) => ({ _id: id, name, isActive, createdAt: '2024-01-01' });
const listOf = (...list) => ({ data: { data: list } });

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppShell>
        <p>Page content</p>
      </AppShell>
    </MemoryRouter>
  );

const transfersLink = () => within(mainNav()).queryByRole('link', { name: 'Transfers' });

describe('AppShell for one-branch and multi-branch shops', () => {
  beforeEach(async () => {
    await act(() => setLanguage('en'));
    mockUser = { id: 'u1', firstName: 'Akmal', role: 'admin', organizationId: 'o1' };
    mockPermissions = null;
  });

  it('one open branch: no Transfers, a plain branch label and no "All branches"', async () => {
    getBranches.mockResolvedValueOnce(listOf(branch('b1', 'Lahore'), branch('b2', 'Multan', false)));
    renderAt('/stock');

    expect(await screen.findByTestId('branch-label')).toHaveTextContent('Lahore');
    expect(within(mainNav()).getByRole('link', { name: 'Stock corrections' })).toBeInTheDocument();
    expect(transfersLink()).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Choose branch' })).not.toBeInTheDocument();
    expect(screen.queryByText('All branches')).not.toBeInTheDocument();
  });

  it('three branches: Transfers and "All branches" are there', async () => {
    getBranches.mockResolvedValueOnce(listOf(branch('b1', 'Lahore'), branch('b2', 'Multan'), branch('b3', 'Okara')));
    renderAt('/stock');

    expect(await screen.findByRole('combobox', { name: 'Choose branch' })).toHaveTextContent('All branches');
    expect(transfersLink()).toBeInTheDocument();
  });

  it('a manager (branch directory) sees Transfers with 3 branches and not with 1', async () => {
    mockUser = { id: 'u2', firstName: 'Bilal', role: 'manager', branchId: { _id: 'b1', name: 'Lahore' } };
    mockPermissions = { stock: { view: true }, transfers: { view: true }, adjustments: { view: true } };
    getBranchDirectory.mockClear();

    getBranchDirectory.mockResolvedValueOnce(listOf(branch('b1', 'Lahore'), branch('b2', 'Multan'), branch('b3', 'Okara')));
    const first = renderAt('/stock');
    expect(await screen.findByRole('link', { name: 'Transfers' })).toBeInTheDocument();
    first.unmount();

    getBranchDirectory.mockResolvedValueOnce(listOf(branch('b1', 'Lahore')));
    renderAt('/stock');
    await waitFor(() => expect(getBranchDirectory).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('link', { name: 'Stock corrections' })).toBeInTheDocument();
    await act(async () => {});
    expect(transfersLink()).not.toBeInTheDocument();
  });

  it('never flashes Transfers or "All branches" while branches load', async () => {
    let resolve;
    getBranches.mockReturnValueOnce(
      new Promise((r) => {
        resolve = r;
      })
    );
    // Watch the whole page: a Transfers link must never be added, not even briefly.
    let flashed = false;
    const observer = new MutationObserver(() => {
      if (document.querySelector('a[href="/stock/transfers"]')) flashed = true;
      if (screen.queryByText('All branches')) flashed = true;
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });

    renderAt('/stock');
    expect(transfersLink()).not.toBeInTheDocument();
    expect(screen.queryByText('All branches')).not.toBeInTheDocument();
    expect(screen.getByTestId('branch-picker-loading')).toBeInTheDocument();

    await act(async () => resolve(listOf(branch('b1', 'Lahore'))));
    expect(await screen.findByTestId('branch-label')).toHaveTextContent('Lahore');
    expect(screen.queryByTestId('branch-picker-loading')).not.toBeInTheDocument();
    expect(transfersLink()).not.toBeInTheDocument();
    observer.disconnect();
    expect(flashed).toBe(false);
  });

  it('fails open: when branches cannot load, Transfers stays visible', async () => {
    getBranches.mockRejectedValueOnce(new Error('network'));
    renderAt('/stock');

    expect(await screen.findByRole('link', { name: 'Transfers' })).toBeInTheDocument();
    expect(screen.queryByTestId('branch-picker-loading')).not.toBeInTheDocument();
  });
});
