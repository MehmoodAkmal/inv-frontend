import { describe, it, expect } from 'vitest';
import customers from '../pages/Customers.jsx?raw';
import payments from '../pages/Payments.jsx?raw';
import customerLedgers from '../pages/CustomerLedgers.jsx?raw';
import accountSettings from '../pages/AccountSettings.jsx?raw';
import CustomersPage from '../pages/Customers.jsx?raw';
import PaymentsPage from '../pages/Payments.jsx?raw';
import CategoriesPage from '../pages/Categories.jsx?raw';
import SalesPage from '../pages/Sales.jsx?raw';
import ExpensesPage from '../pages/Expenses.jsx?raw';
import SalaryPayrollPage from '../pages/SalaryPayroll.jsx?raw';
import AppUsersStaffPage from '../pages/AppUsersStaff.jsx?raw';
import StaffPermissionsPage from '../pages/StaffPermissions.jsx?raw';
import PermissionCard from '../pages/permissions/PermissionCard.jsx?raw';
import AppUsersPage from '../pages/AppUsers.jsx?raw';
import MyTeamPage from '../pages/MyTeam.jsx?raw';
import ItemsCatalogPage from '../pages/ItemsCatalog.jsx?raw';
import CustomerLedgersPage from '../pages/CustomerLedgers.jsx?raw';
import CustomerStatementPage from '../pages/CustomerStatement.jsx?raw';
import CashierStockLookupPage from '../pages/CashierStockLookup.jsx?raw';
import DataTableUi from '../components/ui/DataTable.jsx?raw';
import StatCardUi from '../components/ui/StatCard.jsx?raw';
import BadgeUi from '../components/ui/Badge.jsx?raw';
import EmptyStateUi from '../components/ui/EmptyState.jsx?raw';
import ModalUi from '../components/ui/Modal.jsx?raw';
import PaginationUi from '../components/ui/Pagination.jsx?raw';
import SkeletonCardUi from '../components/ui/SkeletonCard.jsx?raw';
import NotificationBellUi from '../components/ui/NotificationBell.jsx?raw';
import ErrorBoundaryUi from '../components/ui/ErrorBoundary.jsx?raw';
import indexCss from '../index.css?raw';

const FILES = {
  'Customers.jsx': customers,
  'Payments.jsx': payments,
  'CustomerLedgers.jsx': customerLedgers,
};

// Raw palette classes that don't follow the theme in dark mode.
// `brand-900/50` (the drawer backdrop) is allowed on purpose.
const RAW_COLOUR =
  /\b(gray|slate|neutral|emerald|rose|amber|violet|blue|purple)-\d|bg-white|text-white|bg-gradient|primary-(50|100|500|600|700)\b|brand-(50|100|200|300|400|500|700)\b/;
// Physical alignment breaks the Urdu (RTL) layout; use text-start / text-end.
const PHYSICAL_ALIGN = /\btext-(left|right)\b/;

describe('dark mode guard: customers and payments pages', () => {
  for (const [name, src] of Object.entries(FILES)) {
    it(`${name} uses theme tokens, not raw palette colours`, () => {
      const lines = src
        .split('\n')
        .map((line, i) => `${i + 1}: ${line.trim()}`)
        .filter((line) => RAW_COLOUR.test(line));
      expect(lines).toEqual([]);
    });

    it(`${name} has no text-left / text-right`, () => {
      expect(src).not.toMatch(PHYSICAL_ALIGN);
    });
  }

  it('the guard catches the old patterns', () => {
    const old = [
      'bg-emerald-50 text-emerald-700',
      'bg-violet-100',
      'bg-white',
      'text-white',
      'bg-gradient-to-r',
      'bg-primary-600',
      'text-primary-500',
      'text-brand-400',
      'bg-brand-50/50',
      'text-neutral-900',
      'text-amber-700',
      'bg-rose-400',
    ];
    for (const cls of old) expect(cls).toMatch(RAW_COLOUR);
    expect('text-left').toMatch(PHYSICAL_ALIGN);
    expect('text-right').toMatch(PHYSICAL_ALIGN);
  });

  it('allows the tokens and the drawer backdrop', () => {
    const ok = [
      'bg-brand-900/50',
      'bg-primary text-primary-foreground',
      'bg-success/10 text-success ring-success/25',
      'bg-surface-raised border-border text-fg text-muted',
      'text-start',
    ];
    for (const cls of ok) {
      expect(cls).not.toMatch(RAW_COLOUR);
      expect(cls).not.toMatch(PHYSICAL_ALIGN);
    }
  });
});

describe('dark mode guard: AccountSettings fallback role badge', () => {
  it('no longer uses the raw neutral fallback', () => {
    expect(accountSettings).not.toContain('bg-neutral-100 text-neutral-800 border-neutral-200');
    expect(accountSettings).toContain("bg: 'bg-fg/5 text-fg border-border'");
  });
});

describe('dark mode guard: shared index.css classes', () => {
  it('has no dark overrides for the token-based classes', () => {
    expect(indexCss).not.toMatch(/\.dark \.card\b/);
    expect(indexCss).not.toMatch(/\.dark \.table-/);
    expect(indexCss).not.toContain("data-theme='dark'");
  });

  it('.table-th uses text-start', () => {
    const rule = indexCss.match(/\.table-th\s*\{([^}]*)\}/);
    expect(rule).not.toBeNull();
    expect(rule[1]).toMatch(/\btext-start\b/);
    expect(rule[1]).not.toMatch(/\btext-left\b/);
  });
});

const THEMED = {
  'Customers.jsx': CustomersPage,
  'Payments.jsx': PaymentsPage,
  'Categories.jsx': CategoriesPage,
  'Sales.jsx': SalesPage,
  'Expenses.jsx': ExpensesPage,
  'SalaryPayroll.jsx': SalaryPayrollPage,
  'AppUsersStaff.jsx': AppUsersStaffPage,
  'StaffPermissions.jsx': StaffPermissionsPage,
  'PermissionCard.jsx': PermissionCard,
  'AppUsers.jsx': AppUsersPage,
  'MyTeam.jsx': MyTeamPage,
  'ItemsCatalog.jsx': ItemsCatalogPage,
  'CustomerLedgers.jsx': CustomerLedgersPage,
  'CustomerStatement.jsx': CustomerStatementPage,
  'CashierStockLookup.jsx': CashierStockLookupPage,
  'ui/DataTable.jsx': DataTableUi,
  'ui/StatCard.jsx': StatCardUi,
  'ui/Badge.jsx': BadgeUi,
  'ui/EmptyState.jsx': EmptyStateUi,
  'ui/Modal.jsx': ModalUi,
  'ui/Pagination.jsx': PaginationUi,
  'ui/SkeletonCard.jsx': SkeletonCardUi,
  'ui/NotificationBell.jsx': NotificationBellUi,
  'ui/ErrorBoundary.jsx': ErrorBoundaryUi,
};

// Category badges in Expenses keep their own colours on purpose.
const OLD_PALETTE =
  /(?<![\w-])(?:text|bg|border|divide|ring|from|to|fill|stroke)(?:-[tblrsexy])?-(?:(?:gray|neutral|brand|indigo|rose|emerald|amber)-(?:\d|accent)|white(?![\w-]))/;

describe('theme guard: admin pages and shared ui', () => {
  for (const [name, src] of Object.entries(THEMED)) {
    const code = src.split('\n').filter((line) => !/badgeClass: '/.test(line)).join('\n');
    it(`${name} uses theme tokens`, () => {
      expect(code.split('\n').filter((line) => OLD_PALETTE.test(line))).toEqual([]);
    });
    it(`${name} has no uppercase labels or font-mono`, () => {
      expect(code).not.toMatch(/(?<![\w-])(uppercase|font-mono)(?![\w-])/);
    });
  }
});
