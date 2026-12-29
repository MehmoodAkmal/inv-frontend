/**
 * The app's main navigation, as data. Labels are i18n keys (src/i18n/*.json),
 * icons are keys into navIcons.jsx.
 *
 * Access rules mirror App.jsx routes and the old Sidebar:
 *  - roles: who may see the item at all.
 *  - permission: [module, action] that managers/cashiers must have.
 *  - anyPermission: [[module, action], …] — at least one of them.
 *    Owners (admin) and superAdmin skip permission checks, like RoleRoute does.
 *  - feature: hidden when the shop doesn't have it (utils/features), the owner too.
 *  - multiBranchOnly: hidden unless the shop has 2+ active branches.
 *  - dailyRatesOnly: hidden unless a product has a daily rate (filterNav's hasDailyRates).
 *  - ledgerNotStarted: shown only until the ledger has started (filterNav's ledgerStarted).
 *
 * The Counter (/pos) is not in the rail: it opens from the top bar's
 * "New sale" button (ShellTopBar), which uses COUNTER_LINK below.
 */

import { hasFeature } from '../utils/features';

const ALL_STAFF = ['admin', 'manager', 'cashier'];
const OWNER_AND_MANAGER = ['admin', 'manager'];
const OWNER = ['admin'];

/** Who may open the Counter: checked with canSeeItem() for the top-bar "New sale" button. */
export const COUNTER_LINK = { to: '/pos', roles: ALL_STAFF, permission: ['sales', 'create'] };

export const NAV_SECTIONS = [
  {
    id: 'home',
    labelKey: 'nav.sections.home',
    icon: 'home',
    items: [
      // Cashiers are sent from /dashboard to /pos, so Home is not shown to them.
      {
        to: '/dashboard',
        labelKey: 'nav.items.home',
        icon: 'home',
        roles: OWNER_AND_MANAGER,
        end: true,
      },
    ],
  },
  {
    id: 'sell',
    labelKey: 'nav.sections.sell',
    icon: 'counter',
    items: [
      {
        to: '/sales',
        labelKey: 'nav.items.sales',
        icon: 'receipt',
        roles: ALL_STAFF,
        permission: ['sales', 'view'],
        // /sales/review has its own item
        end: true,
      },
      {
        // Offline Counter sales that sold more than the branch had
        to: '/sales/review',
        labelKey: 'nav.items.salesReview',
        icon: 'checklist',
        roles: ALL_STAFF,
        permission: ['sales', 'review'],
      },
      {
        to: '/customers', feature: 'udhaar',
        labelKey: 'nav.items.customers',
        icon: 'people',
        roles: ALL_STAFF,
        permission: ['customers', 'view'],
      },
      {
        // Customer balances the owner gave up on (bad debt): owner only
        to: '/customers/write-offs', feature: 'udhaar',
        labelKey: 'nav.items.writeOffs',
        icon: 'dues',
        roles: OWNER,
      },
      {
        to: '/payments', feature: 'udhaar',
        labelKey: 'nav.items.receivePayment',
        icon: 'cash',
        roles: ALL_STAFF,
        permission: ['payments', 'viewLedger'],
      },
      {
        to: '/customer-ledgers', feature: 'udhaar',
        labelKey: 'nav.items.customerDues',
        icon: 'dues',
        roles: ALL_STAFF,
        permission: ['payments', 'viewLedger'],
      },
      {
        // Count the cash drawer at the end of the day (staff: their own branch)
        to: '/day-close', feature: 'dayClose',
        labelKey: 'nav.items.dayClose',
        icon: 'drawer',
        roles: ALL_STAFF,
        permission: ['dayClose', 'view'],
        // /day-close/history has its own item
        end: true,
      },
    ],
  },
  {
    id: 'stock',
    labelKey: 'nav.sections.stock',
    icon: 'box',
    items: [
      {
        to: '/categories',
        labelKey: 'nav.items.categories',
        icon: 'tag',
        roles: ALL_STAFF,
        permission: ['categories', 'view'],
      },
      {
        to: '/items',
        labelKey: 'nav.items.products',
        icon: 'box',
        roles: ALL_STAFF,
        permission: ['items', 'view'],
      },
      {
        // Products whose price changes every day (vegetables, chicken)
        to: '/rates',
        labelKey: 'nav.items.rates',
        icon: 'trend',
        roles: OWNER,
        dailyRatesOnly: true,
      },
      {
        to: '/stock',
        labelKey: 'nav.items.stockLevels',
        icon: 'levels',
        roles: ALL_STAFF,
        permission: ['stock', 'view'],
        // /stock/transfers etc. have their own items
        end: true,
      },
      {
        to: '/stock/transfers', feature: 'transfers',
        labelKey: 'nav.items.transfers',
        icon: 'transfer',
        roles: ALL_STAFF,
        permission: ['transfers', 'view'],
        // Hidden for shops with fewer than 2 active branches
        multiBranchOnly: true,
      },
      {
        to: '/stock/adjustments', feature: 'adjustments',
        labelKey: 'nav.items.adjustments',
        icon: 'adjust',
        roles: ALL_STAFF,
        permission: ['adjustments', 'view'],
      },
      {
        to: '/stock/counts', feature: 'stockCounts',
        labelKey: 'nav.items.stockCounts',
        icon: 'count',
        roles: ALL_STAFF,
        permission: ['stockCounts', 'view'],
      },
      {
        // Stock in (the old /purchase-entry link redirects here)
        to: '/stock/in',
        labelKey: 'nav.items.stockIn',
        icon: 'stockIn',
        roles: OWNER_AND_MANAGER,
        permission: ['stock', 'addPurchase'],
      },
      {
        // The supplier's bills entered with Stock in
        to: '/stock/bills',
        labelKey: 'nav.items.purchaseBills',
        icon: 'receipt',
        roles: OWNER_AND_MANAGER,
        permission: ['stock', 'addPurchase'],
      },
      {
        to: '/suppliers', feature: 'suppliers',
        labelKey: 'nav.items.suppliers',
        icon: 'truck',
        roles: ALL_STAFF,
        permission: ['suppliers', 'view'],
      },
    ],
  },
  {
    id: 'money',
    labelKey: 'nav.sections.money',
    icon: 'cash',
    items: [
      {
        to: '/expenses', feature: 'expenses',
        labelKey: 'nav.items.expenses',
        icon: 'expense',
        roles: OWNER_AND_MANAGER,
        permission: ['expenses', 'view'],
      },
      {
        to: '/salary', feature: 'salaries',
        labelKey: 'nav.items.salaries',
        icon: 'salary',
        roles: OWNER_AND_MANAGER,
        permission: ['salary', 'view'],
      },
      { to: '/employees', feature: 'salaries', labelKey: 'nav.items.employees', icon: 'person', roles: OWNER },
      {
        to: '/day-close/history', feature: 'dayClose',
        labelKey: 'nav.items.dayCloseHistory',
        icon: 'calendar',
        roles: OWNER_AND_MANAGER,
        permission: ['dayClose', 'view'],
      },
    ],
  },
  {
    id: 'reports',
    labelKey: 'nav.sections.reports',
    icon: 'summary',
    // Report screens (Phase 4).
    items: [
      {
        to: '/reports/business-summary', feature: 'reports',
        labelKey: 'nav.items.businessSummary',
        icon: 'summary',
        roles: ALL_STAFF,
        permission: ['reports', 'dashboard'],
      },
      {
        to: '/reports/branches', feature: 'reports',
        labelKey: 'nav.items.branchResults',
        icon: 'compare',
        roles: OWNER,
        multiBranchOnly: true,
      },
      {
        to: '/reports/profit-loss', feature: 'profitReports',
        labelKey: 'nav.items.profitLoss',
        icon: 'trend',
        roles: ALL_STAFF,
        permission: ['reports', 'profitLoss'],
      },
      {
        to: '/reports/stock', feature: 'reports',
        labelKey: 'nav.items.stockReport',
        icon: 'box',
        roles: ALL_STAFF,
        permission: ['reports', 'lowStock'],
      },
      {
        to: '/reports/products', feature: 'reports',
        labelKey: 'nav.items.productSales',
        icon: 'tag',
        roles: ALL_STAFF,
        permission: ['reports', 'dashboard'],
      },
      {
        to: '/reports/customer-dues', feature: 'udhaar',
        labelKey: 'nav.items.duesReport',
        icon: 'dues',
        roles: ALL_STAFF,
        permission: ['payments', 'viewLedger'],
      },
      {
        to: '/reports/supplier-dues', feature: 'suppliers',
        labelKey: 'nav.items.supplierDues',
        icon: 'truck',
        roles: ALL_STAFF,
        permission: ['suppliers', 'view'],
      },
      {
        to: '/reports',
        labelKey: 'nav.items.allReports',
        icon: 'reports',
        roles: ALL_STAFF,
        // Shown when the person may open at least one report
        // [module, action, the report's feature]
        anyPermission: [
          ['reports', 'dashboard', 'reports'],
          ['reports', 'profitLoss', 'profitReports'],
          ['reports', 'lowStock', 'reports'],
          ['payments', 'viewLedger', 'udhaar'],
          ['suppliers', 'view', 'suppliers'],
        ],
        end: true,
      },
    ],
  },
  {
    // The books (General ledger). Owner only; Phase 1 has Money accounts.
    id: 'accounts',
    labelKey: 'nav.sections.accounts',
    icon: 'book',
    ownerOnly: true,
    items: [
      { to: '/accounts/money', feature: 'moneyAccounts', labelKey: 'nav.items.moneyAccounts', icon: 'cash', roles: OWNER },
      {
        // Go-live of the books; gone once the ledger has started
        to: '/accounts/start', feature: 'accounting',
        labelKey: 'nav.items.startLedger',
        icon: 'checklist',
        roles: OWNER,
        ledgerNotStarted: true,
      },
      { to: '/accounts/moves', feature: 'accounting', labelKey: 'nav.items.moneyMoves', icon: 'cash', roles: OWNER },
      { to: '/accounts/journal', feature: 'accounting', labelKey: 'nav.items.journal', icon: 'book', roles: OWNER },
      { to: '/accounts/trial-balance', feature: 'accounting', labelKey: 'nav.items.trialBalance', icon: 'scale', roles: OWNER },
      { to: '/accounts/ledger', feature: 'accounting', labelKey: 'nav.items.generalLedger', icon: 'book', roles: OWNER },
      { to: '/accounts/balance-sheet', feature: 'accounting', labelKey: 'nav.items.balanceSheet', icon: 'scale', roles: OWNER },
      { to: '/accounts/profit-loss', feature: 'accounting', labelKey: 'nav.items.ledgerProfitLoss', icon: 'trend', roles: OWNER },
      { to: '/accounts/checks', feature: 'accounting', labelKey: 'nav.items.checks', icon: 'checklist', roles: OWNER },
    ],
  },
  {
    id: 'settings',
    labelKey: 'nav.sections.settings',
    icon: 'settings',
    ownerOnly: true,
    items: [
      { to: '/branches', labelKey: 'nav.items.branches', icon: 'building', roles: OWNER },
      { to: '/staff', labelKey: 'nav.items.team', icon: 'team', roles: OWNER },
      { to: '/permissions', labelKey: 'nav.items.accessRights', icon: 'lock', roles: OWNER },
      { to: '/account-settings', labelKey: 'nav.items.account', icon: 'settings', roles: OWNER },
    ],
  },
];

/**
 * Super Admin (the Dukaan Plus team) menu: clients and growth, never a shop's
 * business pages. Same URLs as before; only the menu and pages are new.
 */
const SUPER_ADMIN = ['superAdmin'];

export const SUPERADMIN_NAV_SECTIONS = [
  {
    id: 'home',
    labelKey: 'nav.sections.home',
    icon: 'home',
    items: [{ to: '/superadmin', labelKey: 'nav.items.home', icon: 'home', roles: SUPER_ADMIN, end: true }],
  },
  {
    id: 'clients',
    labelKey: 'nav.sections.clients',
    icon: 'building',
    items: [
      { to: '/superadmin/organizations', labelKey: 'nav.items.clients', icon: 'building', roles: SUPER_ADMIN },
      { to: '/superadmin/users', labelKey: 'nav.items.people', icon: 'team', roles: SUPER_ADMIN },
    ],
  },
  {
    id: 'growth',
    labelKey: 'nav.sections.growth',
    icon: 'trend',
    items: [
      { to: '/superadmin/signup-trends', labelKey: 'nav.items.newClients', icon: 'trend', roles: SUPER_ADMIN },
      { to: '/superadmin/activity', labelKey: 'nav.items.busiestClients', icon: 'compare', roles: SUPER_ADMIN },
    ],
  },
  {
    // id 'settings' puts it at the bottom of the rail
    id: 'settings',
    labelKey: 'nav.sections.account',
    icon: 'settings',
    items: [{ to: '/account-settings', labelKey: 'nav.items.myAccount', icon: 'settings', roles: SUPER_ADMIN }],
  },
];

/** The menu sections for this person: the team's own menu for Super Admin. */
export function navSectionsFor(user) {
  return user?.role === 'superAdmin' ? SUPERADMIN_NAV_SECTIONS : NAV_SECTIONS;
}

const PERMISSION_EXEMPT_ROLES = ['admin', 'superAdmin'];

/** Same check as RoleRoute / old Sidebar for a single nav item. */
export function canSeeItem(item, user, permissions, permissionsLoading = false) {
  const role = user?.role;
  if (!role || !item.roles.includes(role) || !hasFeature(user, item.feature)) return false;
  const exempt = PERMISSION_EXEMPT_ROLES.includes(role);
  if (!item.permission && !item.anyPermission) return true;
  const any = item.anyPermission?.filter(([, , feature]) => hasFeature(user, feature));
  if (any && !any.length) return false;
  if (exempt) return true;
  if (permissionsLoading) return false;
  const has = ([module, action]) => Boolean(permissions?.[module]?.[action]);
  if (any) return any.some(has);
  return has(item.permission);
}

/**
 * Navigation for one user: hides items they can't open and sections left empty.
 * Pure function, so it can be unit-tested.
 */
export function filterNav(
  user,
  permissions,
  { permissionsLoading = false, sections = NAV_SECTIONS, multiBranch = true, ledgerStarted = false, hasDailyRates = false } = {}
) {
  return sections
    .filter((section) => !section.ownerOnly || user?.role === 'admin')
    .map((section) => ({
      ...section,
      items: section.items.filter(
        (item) =>
          (!item.multiBranchOnly || multiBranch) &&
          (!item.dailyRatesOnly || hasDailyRates) &&
          (!item.ledgerNotStarted || !ledgerStarted) &&
          canSeeItem(item, user, permissions, permissionsLoading)
      ),
    }))
    .filter((section) => section.items.length > 0);
}

const matchesPath = (item, path) =>
  item.end ? path === item.to : path === item.to || path.startsWith(`${item.to}/`);

/**
 * Should this item be highlighted only on its exact path? Also when a deeper
 * item owns the current page (/customers/write-offs), so one item lights up.
 */
export function matchesExactly(item, items, path) {
  return Boolean(item.end) || items.some((o) => o.to.startsWith(`${item.to}/`) && matchesPath(o, path));
}

/** The (filtered) section that holds the current page; falls back to the first one. */
export function sectionForPath(sections, path) {
  return sections.find((s) => s.items.some((i) => matchesPath(i, path))) ?? sections[0] ?? null;
}

/**
 * User menu: "Finish setup" for owners while guided setup is not complete
 * (hidden until the setup status has loaded).
 */
export function showSetupLink(user, setupStatus) {
  return user?.role === 'admin' && Boolean(setupStatus) && setupStatus.complete === false;
}
