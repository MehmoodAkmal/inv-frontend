import { hasFeature } from '../../utils/features';

/**
 * The reports: where they live, who may open them and the plain question
 * each one answers. The Reports home, routes and menu follow the same rules.
 */
export const REPORTS = [
  {
    id: 'business-summary',
    feature: 'reports',
    path: '/reports/business-summary',
    icon: 'summary',
    titleKey: 'nav.items.businessSummary',
    questionKey: 'reports.catalog.summary',
    permission: ['reports', 'dashboard'],
  },
  {
    id: 'branches',
    feature: 'reports',
    path: '/reports/branches',
    icon: 'compare',
    titleKey: 'nav.items.branchResults',
    questionKey: 'reports.catalog.branches',
    ownerOnly: true,
    // Needs 2+ active branches to compare
    multiBranchOnly: true,
  },
  {
    id: 'profit-loss',
    feature: 'profitReports',
    path: '/reports/profit-loss',
    icon: 'trend',
    titleKey: 'nav.items.profitLoss',
    questionKey: 'reports.catalog.profitLoss',
    permission: ['reports', 'profitLoss'],
  },
  {
    id: 'stock',
    feature: 'reports',
    path: '/reports/stock',
    icon: 'box',
    titleKey: 'nav.items.stockReport',
    questionKey: 'reports.catalog.stock',
    permission: ['reports', 'lowStock'],
  },
  {
    id: 'products',
    feature: 'reports',
    path: '/reports/products',
    icon: 'tag',
    titleKey: 'nav.items.productSales',
    questionKey: 'reports.catalog.products',
    permission: ['reports', 'dashboard'],
  },
  {
    id: 'customer-dues',
    feature: 'udhaar',
    path: '/reports/customer-dues',
    icon: 'dues',
    titleKey: 'nav.items.duesReport',
    questionKey: 'reports.catalog.dues',
    permission: ['payments', 'viewLedger'],
  },
  {
    // Whole business, as of now (suppliers are not tied to a branch)
    id: 'supplier-dues',
    feature: 'suppliers',
    path: '/reports/supplier-dues',
    icon: 'truck',
    titleKey: 'nav.items.supplierDues',
    questionKey: 'reports.catalog.supplierDues',
    permission: ['suppliers', 'view'],
  },
];

/**
 * Same rule as RoleRoute: the owner opens everything, staff need the permission.
 * multiBranch: false hides reports that only make sense with 2+ branches.
 */
export function canOpenReport(report, user, permissions, { multiBranch = true } = {}) {
  const role = user?.role;
  if (!role || role === 'superAdmin' || !hasFeature(user, report.feature)) return false;
  if (report.multiBranchOnly && !multiBranch) return false;
  if (role === 'admin') return true;
  if (report.ownerOnly) return false;
  const [module, action] = report.permission ?? [];
  return Boolean(permissions?.[module]?.[action]);
}

export const reportsFor = (user, permissions, options = {}) =>
  REPORTS.filter((r) => canOpenReport(r, user, permissions, options));
