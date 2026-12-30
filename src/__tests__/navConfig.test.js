import { describe, it, expect } from 'vitest';
import {
  canSeeItem,
  COUNTER_LINK,
  filterNav,
  NAV_SECTIONS,
  navSectionsFor,
  sectionForPath,
  showSetupLink,
  SUPERADMIN_NAV_SECTIONS,
} from '../navigation/navConfig';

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
  transfers: { view: true },
  adjustments: { view: true },
  stockCounts: { view: true },
};

describe('navConfig filterNav', () => {
  it('shows the owner every section and item', () => {
    const nav = filterNav({ role: 'admin' }, null, { hasDailyRates: true });
    expect(ids(nav)).toEqual(['home', 'sell', 'stock', 'money', 'reports', 'accounts', 'settings']);
    expect(paths(nav)).toEqual(paths(NAV_SECTIONS));
  });

  it('ignores permissions for the owner (like RoleRoute)', () => {
    const nav = filterNav({ role: 'admin' }, {}, { permissionsLoading: true });
    expect(paths(nav)).toContain('/stock/in');
  });

  it('hides owner-only items and Settings from a manager with full permissions', () => {
    const nav = filterNav({ role: 'manager' }, FULL_STAFF_PERMS);
    const p = paths(nav);
    expect(ids(nav)).not.toContain('settings');
    for (const ownerOnly of ['/employees', '/reports/branches', '/branches', '/staff', '/permissions']) {
      expect(p).not.toContain(ownerOnly);
    }
    expect(p).toEqual(
      expect.arrayContaining(['/dashboard', '/stock/in', '/expenses', '/salary', '/reports/business-summary', '/reports'])
    );
    expect(p).not.toContain('/pos');
    // FULL_STAFF_PERMS has no reports.profitLoss / lowStock
    expect(p).not.toContain('/reports/profit-loss');
    expect(p).not.toContain('/reports/stock');
  });

  it('hides items whose permission a manager lacks, and empty sections', () => {
    const nav = filterNav({ role: 'manager' }, { sales: { view: true } });
    expect(paths(nav)).toEqual(['/dashboard', '/sales']);
    expect(ids(nav)).toEqual(['home', 'sell']);
  });

  it('gives a cashier only cashier routes they have permission for', () => {
    const nav = filterNav({ role: 'cashier' }, FULL_STAFF_PERMS);
    const p = paths(nav);
    expect(p).toEqual([
      '/sales', '/customers', '/payments', '/customer-ledgers', '/categories', '/items', '/stock',
      '/stock/transfers', '/stock/adjustments', '/stock/counts',
      '/reports/business-summary', '/reports/products', '/reports/customer-dues', '/reports',
    ]);
    expect(ids(nav)).toEqual(['sell', 'stock', 'reports']);
  });

  it('adds transfers, stock corrections and counts to Stock (owner always, staff by permission)', () => {
    const stockPaths = (nav) => nav.find((sec) => sec.id === 'stock').items.map((i) => i.to);
    expect(stockPaths(filterNav({ role: 'admin' }, null))).toEqual([
      '/categories', '/items', '/stock', '/stock/transfers', '/stock/adjustments', '/stock/counts', '/stock/in', '/stock/bills', '/suppliers',
    ]);
    const manager = filterNav({ role: 'manager' }, { stock: { view: true }, transfers: { view: true } });
    expect(stockPaths(manager)).toEqual(['/stock', '/stock/transfers']);
    // "Stock levels" must not also light up on /stock/transfers
    expect(NAV_SECTIONS.find((sec) => sec.id === 'stock').items.find((i) => i.to === '/stock').end).toBe(true);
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

describe("Today's rates in the menu", () => {
  it('shows only to the owner, and only with a daily-rate product', () => {
    expect(paths(filterNav({ role: 'admin' }, null))).not.toContain('/rates');
    const stock = filterNav({ role: 'admin' }, null, { hasDailyRates: true }).find((s) => s.id === 'stock');
    expect(stock.items.map((i) => i.to).slice(0, 3)).toEqual(['/categories', '/items', '/rates']);
    expect(paths(filterNav({ role: 'manager' }, FULL_STAFF_PERMS, { hasDailyRates: true }))).not.toContain('/rates');
  });
});

describe('Counter link (top-bar "New sale", not in the menu)', () => {
  it('never lists the Counter in the menu', () => {
    expect(paths(NAV_SECTIONS)).not.toContain('/pos');
  });

  it.each(['manager', 'cashier'])('gives a %s with only sales.create no Sell section', (role) => {
    const nav = filterNav({ role }, { sales: { create: true } });
    expect(ids(nav)).not.toContain('sell');
    expect(paths(nav)).not.toContain('/pos');
  });

  it('lets the owner and staff with sales.create open the Counter', () => {
    expect(COUNTER_LINK.to).toBe('/pos');
    expect(canSeeItem(COUNTER_LINK, { role: 'admin' }, null)).toBe(true);
    expect(canSeeItem(COUNTER_LINK, { role: 'admin' }, null, true)).toBe(true);
    const sell = { sales: { create: true } };
    expect(canSeeItem(COUNTER_LINK, { role: 'manager' }, sell)).toBe(true);
    expect(canSeeItem(COUNTER_LINK, { role: 'cashier' }, sell)).toBe(true);
  });

  it('hides the Counter without sales.create, while loading, and from superAdmin', () => {
    const viewOnly = { sales: { view: true } };
    expect(canSeeItem(COUNTER_LINK, { role: 'manager' }, viewOnly)).toBe(false);
    expect(canSeeItem(COUNTER_LINK, { role: 'cashier' }, {})).toBe(false);
    expect(canSeeItem(COUNTER_LINK, { role: 'cashier' }, { sales: { create: true } }, true)).toBe(false);
    expect(canSeeItem(COUNTER_LINK, { role: 'superAdmin' }, null)).toBe(false);
    expect(canSeeItem(COUNTER_LINK, null, null)).toBe(false);
  });
});

describe('navConfig setup link and branch pages', () => {
  it('offers "Finish setting up" to owners only while setup is not complete', () => {
    expect(showSetupLink({ role: 'admin' }, { complete: false })).toBe(true);
    expect(showSetupLink({ role: 'admin' }, { complete: true })).toBe(false);
    expect(showSetupLink({ role: 'admin' }, undefined)).toBe(false); // not loaded yet
    expect(showSetupLink({ role: 'manager' }, { complete: false })).toBe(false);
  });

  it('keeps Settings -> Branches pointing at /branches and highlights it on a branch page', () => {
    const nav = filterNav({ role: 'admin' }, null);
    const settings = nav.find((s) => s.id === 'settings');
    expect(settings.items.map((i) => i.to)).toContain('/branches');
    expect(sectionForPath(nav, '/branches/abc123').id).toBe('settings');
    // A page the menu does not have belongs to no section
    expect(sectionForPath(nav, '/somewhere-else')).toBeNull();
  });

  it('lists the new report screens under Reports, each by its own permission', () => {
    const reportPaths = (nav) => nav.find((sec) => sec.id === 'reports')?.items.map((i) => i.to) ?? [];
    expect(reportPaths(filterNav({ role: 'admin' }, null))).toEqual([
      '/reports/business-summary', '/reports/branches', '/reports/profit-loss', '/reports/stock',
      '/reports/products', '/reports/customer-dues', '/reports/supplier-dues', '/reports',
    ]);
    // Old report URLs are no longer in the new menu
    const all = paths(filterNav({ role: 'admin' }, null));
    for (const old of ['/admin/reports', '/branch-comparison', '/profit-loss']) expect(all).not.toContain(old);

    const cashier = filterNav({ role: 'cashier' }, { reports: { dashboard: true, profitLoss: false, lowStock: false } });
    expect(reportPaths(cashier)).toEqual(['/reports/business-summary', '/reports/products', '/reports']);

    const manager = filterNav({ role: 'manager' }, { reports: { profitLoss: true, lowStock: true } });
    expect(reportPaths(manager)).toEqual(['/reports/profit-loss', '/reports/stock', '/reports']);
  });

  it('shows "All reports" when the person may open any report, and marks it as an exact match', () => {
    const allReports = NAV_SECTIONS.find((sec) => sec.id === 'reports').items.find((i) => i.to === '/reports');
    expect(allReports.end).toBe(true);
    expect(canSeeItem(allReports, { role: 'cashier' }, { payments: { viewLedger: true } })).toBe(true);
    expect(canSeeItem(allReports, { role: 'cashier' }, { sales: { view: true } })).toBe(false);
    expect(canSeeItem(allReports, { role: 'cashier' }, { payments: { viewLedger: true } }, true)).toBe(false);
    expect(sectionForPath(filterNav({ role: 'admin' }, null), '/reports/stock').id).toBe('reports');
  });
});

describe('navConfig for the Super Admin', () => {
  const superAdmin = { role: 'superAdmin' };

  it('gives the Super Admin Home, Clients, Growth and Account, in that order', () => {
    const nav = filterNav(superAdmin, null, { sections: navSectionsFor(superAdmin) });
    expect(ids(nav)).toEqual(['home', 'clients', 'growth', 'settings']);
    expect(paths(nav)).toEqual([
      '/superadmin',
      '/superadmin/organizations',
      '/superadmin/users',
      '/superadmin/signup-trends',
      '/superadmin/activity',
      '/account-settings',
    ]);
    expect(nav.find((s) => s.id === 'settings').labelKey).toBe('nav.sections.account');
    expect(sectionForPath(nav, '/superadmin').id).toBe('home');
    expect(sectionForPath(nav, '/superadmin/users').id).toBe('clients');
    expect(sectionForPath(nav, '/superadmin/activity').id).toBe('growth');
  });

  it('keeps the shop menus for owners, managers and cashiers', () => {
    for (const role of ['admin', 'manager', 'cashier']) {
      expect(navSectionsFor({ role })).toBe(NAV_SECTIONS);
    }
    expect(ids(filterNav({ role: 'admin' }, null, { sections: navSectionsFor({ role: 'admin' }) }))).toEqual([
      'home',
      'sell',
      'stock',
      'money',
      'reports',
      'accounts',
      'settings',
    ]);
    // The team menu is never shown to shop staff
    for (const role of ['admin', 'manager', 'cashier']) {
      expect(filterNav({ role }, FULL_STAFF_PERMS, { sections: SUPERADMIN_NAV_SECTIONS })).toEqual([]);
    }
  });

  it('still shows the Super Admin nothing from the shop menu', () => {
    expect(filterNav(superAdmin, null)).toEqual([]);
  });
});

describe('navConfig Accounts section (money accounts)', () => {
  it('is owner only and holds Money accounts', () => {
    const section = NAV_SECTIONS.find((sec) => sec.id === 'accounts');
    expect(section.ownerOnly).toBe(true);
    expect(section.labelKey).toBe('nav.sections.accounts');
    expect(section.items.map((i) => i.to)).toEqual(['/accounts/money', '/accounts/start', '/accounts/moves', '/accounts/journal', '/accounts/trial-balance', '/accounts/ledger', '/accounts/balance-sheet', '/accounts/profit-loss', '/accounts/checks']);
    expect(paths(filterNav({ role: 'admin' }, null))).toEqual(expect.arrayContaining(['/accounts/money', '/accounts/trial-balance', '/accounts/ledger', '/accounts/balance-sheet']));
    expect(sectionForPath(filterNav({ role: 'admin' }, null), '/accounts/money').id).toBe('accounts');
  });

  it('is never shown to managers or cashiers, whatever their permissions', () => {
    const everything = { ...FULL_STAFF_PERMS, sales: { view: true, create: true, review: true } };
    for (const role of ['manager', 'cashier']) {
      const nav = filterNav({ role }, everything);
      expect(ids(nav)).not.toContain('accounts');
      expect(paths(nav)).not.toContain('/accounts/money');
      expect(paths(nav)).not.toContain('/accounts/trial-balance');
      expect(paths(nav)).not.toContain('/accounts/ledger');
    }
    expect(filterNav({ role: 'superAdmin' }, null).some((s) => s.id === 'accounts')).toBe(false);
  });
});

describe('navConfig multi-branch items', () => {
  const MULTI_ONLY = ['/stock/transfers', '/reports/branches'];

  it('hides Transfers and Branch results for a shop with fewer than 2 branches', () => {
    const owner = paths(filterNav({ role: 'admin' }, null, { multiBranch: false }));
    for (const p of MULTI_ONLY) expect(owner).not.toContain(p);
    // Everything else stays
    expect(owner).toContain('/stock/adjustments');
    expect(owner).toContain('/reports/business-summary');
  });

  it('shows both for a shop with 2 or more branches (and by default)', () => {
    for (const nav of [filterNav({ role: 'admin' }, null, { multiBranch: true }), filterNav({ role: 'admin' }, null)]) {
      for (const p of MULTI_ONLY) expect(paths(nav)).toContain(p);
    }
  });

  it('applies to a manager with transfers.view too', () => {
    const perms = { stock: { view: true }, transfers: { view: true } };
    expect(paths(filterNav({ role: 'manager' }, perms, { multiBranch: true }))).toContain('/stock/transfers');
    const single = paths(filterNav({ role: 'manager' }, perms, { multiBranch: false }));
    expect(single).toContain('/stock');
    expect(single).not.toContain('/stock/transfers');
  });
});

describe('navConfig "Start ledger" (ledgerNotStarted)', () => {
  const owner = { role: 'admin' };
  const start = '/accounts/start';

  it('is shown to the owner until the ledger has started, then gone', () => {
    expect(paths(filterNav(owner, null))).toContain(start);
    expect(paths(filterNav(owner, null, { ledgerStarted: false }))).toContain(start);
    const after = paths(filterNav(owner, null, { ledgerStarted: true }));
    expect(after).not.toContain(start);
  });

  it('keeps Trial balance and General ledger (owner only) whether or not it started', () => {
    for (const ledgerStarted of [false, true]) {
      const p = paths(filterNav(owner, null, { ledgerStarted }));
      expect(p).toEqual(expect.arrayContaining(['/accounts/money', '/accounts/trial-balance', '/accounts/ledger', '/accounts/balance-sheet']));
    }
  });

  it('is never shown to managers, cashiers or the Super Admin', () => {
    for (const role of ['manager', 'cashier', 'superAdmin']) {
      expect(paths(filterNav({ role }, FULL_STAFF_PERMS, { ledgerStarted: false }))).not.toContain(start);
    }
  });
});
