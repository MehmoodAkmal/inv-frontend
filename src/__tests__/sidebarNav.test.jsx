import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { Link, MemoryRouter } from 'react-router-dom';
import SidebarNav from '../navigation/SidebarNav';
import AppShell from '../navigation/AppShell';
import { filterNav, SUPERADMIN_NAV_SECTIONS } from '../navigation/navConfig';
import { setLanguage } from '../i18n';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', firstName: 'Akmal', role: 'admin' }, permissions: null, permissionsLoading: false, logout: vi.fn() }),
}));
vi.mock('../services/branchService', () => ({
  getBranchDirectory: vi.fn(() => Promise.resolve({ data: { data: [] } })),
  getBranches: vi.fn(() => Promise.resolve({ data: { data: [] } })),
  getBranchById: vi.fn(() => Promise.resolve({ data: { data: null } })),
}));

const owner = filterNav({ role: 'admin' }, null);

const show = (path = '/sales', { sections = owner, ...props } = {}) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <SidebarNav sections={sections} {...props} />
      <main>
        <Link to="/stock">go to stock</Link>
        <Link to="/sales">go to sales</Link>
        <Link to="/sales?page=2">next page</Link>
      </main>
    </MemoryRouter>
  );

const nav = () => within(screen.getByRole('navigation', { name: 'Main menu' }));
const section = (name) => nav().getByRole('button', { name });
const openSections = () => nav().queryAllByRole('button', { expanded: true }).map((b) => b.textContent);
const press = (name) => fireEvent.click(section(name));
const go = (name) => fireEvent.click(screen.getByRole('link', { name }));

beforeEach(async () => {
  window.localStorage.clear();
  await act(() => setLanguage('en'));
});
afterEach(() => vi.restoreAllMocks());

describe('side menu list', () => {
  it('lists the sections in order, Settings last, with the current one open', () => {
    show();
    expect(screen.getByText('Counter')).toBeInTheDocument();
    const top = [...screen.getByTestId('nav-scroll').querySelectorAll(':scope > ul > li')];
    expect(top.map((li) => li.firstChild.textContent)).toEqual([
      'Home', 'Sell', 'Stock', 'Money', 'Reports', 'Accounts', 'Settings',
    ]);
    expect(openSections()).toEqual(['Sell']);
    const list = document.getElementById(section('Sell').getAttribute('aria-controls'));
    expect(within(list).getByRole('link', { name: 'Sales' })).toHaveAttribute('aria-current', 'page');
    expect(section('Stock')).not.toHaveAttribute('aria-controls');
  });

  it('opens one section at a time, closes on a second click, and marks a closed section with the current page', () => {
    show();
    expect(section('Sell')).not.toHaveAttribute('aria-current');
    press('Stock');
    expect(openSections()).toEqual(['Stock']);
    expect(section('Sell')).toHaveAttribute('aria-current', 'true');
    expect(section('Stock')).not.toHaveAttribute('aria-current');
    press('Stock');
    expect(openSections()).toEqual([]);
    press('Sell');
    expect(openSections()).toEqual(['Sell']);
    press('Sell');
    expect(openSections()).toEqual([]);
    expect(section('Sell')).toHaveAttribute('aria-current', 'true');
  });

  it('keeps the hand-picked section until the page changes, then follows the page', () => {
    show();
    press('Reports');
    go('next page'); // same page, other query
    expect(openSections()).toEqual(['Reports']);
    go('go to stock');
    expect(openSections()).toEqual(['Stock']);
    go('go to sales'); // the old choice on this page is forgotten
    expect(openSections()).toEqual(['Sell']);
  });

  it('opens and marks nothing on a page the menu does not have', () => {
    show('/somewhere-else');
    expect(openSections()).toEqual([]);
    expect(document.querySelector('[aria-current]')).toBeNull();
  });

  it('links straight to the page when a section has only one', () => {
    show('/stock', { sections: filterNav({ role: 'cashier' }, { sales: { view: true }, stock: { view: true } }) });
    expect(nav().getAllByRole('link').map((a) => a.textContent)).toEqual(['Sales', 'Stock levels']);
    expect(nav().getByRole('link', { name: 'Stock levels' })).toHaveAttribute('aria-current', 'page');
  });

  it('serves the Super Admin menu too', () => {
    show('/superadmin/users', { sections: SUPERADMIN_NAV_SECTIONS });
    expect(openSections()).toEqual(['Clients']);
    expect(nav().getByRole('link', { name: 'My account' })).toHaveAttribute('href', '/account-settings');
  });
});

describe('hiding the side menu', () => {
  it('leaves a labelled strip, is remembered, and keeps focus on the one button', () => {
    const first = show();
    const button = nav().getByRole('button', { name: 'Hide menu' });
    button.focus();
    fireEvent.click(button);
    expect(nav().getByRole('button', { name: 'Show menu' })).toHaveFocus();
    expect(nav().queryByRole('button', { name: 'Hide menu' })).not.toBeInTheDocument();
    expect(openSections()).toEqual([]);
    expect(section('Sell')).toHaveAttribute('aria-current', 'true');
    expect(window.localStorage.getItem('nav-panel-hidden')).toBe('true');
    first.unmount();

    show();
    expect(nav().queryByRole('link', { name: 'Sales' })).not.toBeInTheDocument();
    fireEvent.click(nav().getByRole('button', { name: 'Show menu' }));
    expect(openSections()).toEqual(['Sell']);
    expect(window.localStorage.getItem('nav-panel-hidden')).toBe('false');
  });

  it('a section picked on the strip shows the full list with it open, even the current one', () => {
    for (const name of ['Money', 'Sell']) {
      window.localStorage.setItem('nav-panel-hidden', 'true');
      const view = show();
      section(name).focus();
      press(name);
      expect(openSections()).toEqual([name]);
      expect(section(name)).toHaveFocus();
      view.unmount();
    }
  });

  it('a direct link on the strip does not bring the list back', () => {
    window.localStorage.setItem('nav-panel-hidden', 'true');
    show();
    fireEvent.click(nav().getByRole('link', { name: 'Home' }));
    expect(nav().getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    expect(nav().getByRole('button', { name: 'Show menu' })).toBeInTheDocument();
  });
});

describe('phone drawer', () => {
  it('shows the full list; opening a section keeps it open, picking a page closes it', () => {
    window.localStorage.setItem('nav-panel-hidden', 'true'); // the computer's choice does not count here
    render(
      <MemoryRouter initialEntries={['/sales']}>
        <AppShell>page</AppShell>
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    const drawer = within(screen.getByRole('dialog', { name: /Main menu/ }));
    expect(drawer.getByRole('link', { name: 'Sales' })).toHaveClass('min-h-11');
    expect(drawer.queryByRole('button', { name: /(Hide|Show) menu/ })).not.toBeInTheDocument();
    fireEvent.click(drawer.getByRole('button', { name: 'Stock' }));
    expect(drawer.getByRole('button', { name: 'Stock' })).toHaveClass('min-h-11');
    fireEvent.click(drawer.getByRole('link', { name: 'Stock in' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('keeping the current page in view', () => {
  it('scrolls the list itself, never the page', () => {
    const intoView = vi.spyOn(Element.prototype, 'scrollIntoView');
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
      if (this.dataset.testid === 'nav-scroll') return { top: 64, bottom: 600 };
      if (this.getAttribute('aria-current') === 'page') return { top: 900, bottom: 940 };
      return { top: 100, bottom: 140 };
    });
    show('/account-settings');
    expect(screen.getByTestId('nav-scroll').scrollTop).toBe(940 + 8 - 600);
    expect(intoView).not.toHaveBeenCalled();
  });
});
