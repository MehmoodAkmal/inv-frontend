/**
 * Old addresses that people may still have bookmarked, and where they open now.
 * App.jsx renders each one as a redirect for signed-in people, with no role
 * check of its own: the page it lands on checks who may open it.
 */
export const LEGACY_REDIRECTS = [
  // Old stock and purchase pages
  { from: '/stock-inventory', to: '/stock' },
  { from: '/purchase-entry', to: '/stock/in' },
  { from: '/items-catalog', to: '/items' },
  // Old Counter pages
  { from: '/cashier-pos', to: '/pos' },
  { from: '/pos/history', to: '/pos/sales' },
  { from: '/pos/lookup', to: '/pos/stock' },
  // Old report pages
  { from: '/branch-comparison', to: '/reports/branches' },
  { from: '/admin/reports', to: '/reports/business-summary' },
  { from: '/executive-reports', to: '/reports/business-summary' },
  { from: '/profit-loss', to: '/reports/profit-loss' },
  // Older names of team, salary and account pages
  { from: '/app-users-staff', to: '/staff' },
  { from: '/salary-payroll', to: '/salary' },
  { from: '/settings', to: '/account-settings' },
];
