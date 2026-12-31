import api from './api';

export const getProfitLoss = (params) => api.get('/reports/profit-loss', { params });
export const getBranchComparison = (params) => api.get('/reports/branch-comparison', { params });
export const getLowStock = (params = {}) => api.get('/reports/low-stock', { params });
export const getDashboardSummary = (params = {}) =>
  api.get('/reports/dashboard-summary', { params });

// Balances of now for Home: { branchId, toReceive, toPay, stockValue }, each { amount, … }; a part the person may not see is absent
export const getHomeBalances = (params = {}) => api.get('/reports/home-balances', { params });

// ── Period reports (Phase 4) ────────────────────────────────────────────────
// name: business-summary | branch-performance | profit-loss | stock | product-sales | customer-dues
// params: period, date, startDate, endDate, branchId, compare (see backend reportRoutes.js)
export const getPeriodReport = (name, params = {}) => api.get(`/reports/period/${name}`, { params });

// ── Month close (owner) ─────────────────────────────────────────────────────
export const getMonthCloseStatus = () => api.get('/reports/month-close/status');
export const closeMonth = ({ year, month }) => api.post('/reports/month-close', { year, month });
