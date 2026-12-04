import api from './api';

export const getProfitLoss = (params) => api.get('/reports/profit-loss', { params });
export const getBranchComparison = (params) => api.get('/reports/branch-comparison', { params });
export const getLowStock = (params = {}) => api.get('/reports/low-stock', { params });
export const getDashboardSummary = (params = {}) =>
  api.get('/reports/dashboard-summary', { params });
export const getComprehensiveReport = (params = {}) =>
  api.get('/reports/comprehensive', { params });

// ── Period reports (Phase 4) ────────────────────────────────────────────────
// name: business-summary | branch-performance | profit-loss | stock | product-sales | customer-dues
// params: period, date, startDate, endDate, branchId, compare (see backend reportRoutes.js)
export const getPeriodReport = (name, params = {}) => api.get(`/reports/period/${name}`, { params });

// ── Month close (owner) ─────────────────────────────────────────────────────
export const getMonthCloseStatus = () => api.get('/reports/month-close/status');
export const getClosedMonths = () => api.get('/reports/month-close');
export const closeMonth = ({ year, month }) => api.post('/reports/month-close', { year, month });
