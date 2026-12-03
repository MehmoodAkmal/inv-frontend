import { describe, it, expect } from 'vitest';
import { filterNav, NAV_SECTIONS } from '../navigation/navConfig';

const paths = (sections) => sections.flatMap((s) => s.items.map((i) => i.to));
const ids = (sections) => sections.map((s) => s.id);

const FULL_STAFF_PERMS = {
  sales: { view: true, create: true },
  customers: { view: true },
  payments: { viewLedger: true },
  items: { view: true },
  categories: { view: true },
  stock: { view: true, addPurchase: true },
  expenses: { view: true },
  salary: { view: true },
  reports: { dashboard: true },
};

describe('navConfig filterNav', () => {
  it('shows the owner every section and item', () => {
    const nav = filterNav({ role: 'admin' }, null);
    expect(ids(nav)).toEqual(['home', 'sell', 'stock', 'money', 'reports', 'settings']);
    expect(paths(nav)).toEqual(paths(NAV_SECTIONS));
  });

  it('ignores permissions for the owner (like RoleRoute)', () => {
    const nav = filterNav({ role: 'admin' }, {}, { permissionsLoading: true });
    expect(paths(nav)).toContain('/purchase-entry');
  });

  it('hides owner-only items and Settings from a manager with full permissions', () => {
    const nav = filterNav({ role: 'manager' }, FULL_STAFF_PERMS);
    const p = paths(nav);
    expect(ids(nav)).not.toContain('settings');
    for (const ownerOnly of ['/employees', '/admin/reports', '/branch-comparison', '/branches', '/staff', '/permissions']) {
      expect(p).not.toContain(ownerOnly);
    }
    expect(p).toEqual(expect.arrayContaining(['/dashboard', '/pos', '/purchase-entry', '/expenses', '/salary', '/profit-loss', '/reports']));
  });

  it('hides items whose permission a manager lacks, and empty sections', () => {
    const nav = filterNav({ role: 'manager' }, { sales: { view: true } });
    expect(paths(nav)).toEqual(['/dashboard', '/sales', '/profit-loss']);
    expect(ids(nav)).toEqual(['home', 'sell', 'reports']);
  });

  it('gives a cashier only cashier routes they have permission for', () => {
    const nav = filterNav({ role: 'cashier' }, FULL_STAFF_PERMS);
    const p = paths(nav);
    expect(p).toEqual(['/pos', '/sales', '/customers', '/payments', '/customer-ledgers', '/items', '/categories', '/stock', '/reports']);
    expect(ids(nav)).toEqual(['sell', 'stock', 'reports']);
  });

  it('shows nothing permission-gated while permissions are loading', () => {
    const nav = filterNav({ role: 'cashier' }, FULL_STAFF_PERMS, { permissionsLoading: true });
    expect(nav).toEqual([]);
  });

  it('shows nothing to superAdmin or signed-out users', () => {
    expect(filterNav({ role: 'superAdmin' }, null)).toEqual([]);
    expect(filterNav(null, null)).toEqual([]);
  });
});
