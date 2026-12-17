import api from './api';

/**
 * GET /api/v1/day-close/expected — what the cash drawer of one branch should
 * hold at the end of one day.
 * @param {{ branchId?: string, date?: string }} params  date "YYYY-MM-DD" (default today)
 */
export const getExpectedCash = (params = {}) => api.get('/day-close/expected', { params });

/**
 * POST /api/v1/day-close — save the counted cash (409 when already closed).
 * @param {{ branchId?: string, date?: string, countedCash: number, openingCash?: number,
 *   leftInDrawer?: number, handedToAccountId?: string (owner only), denominations?: { counts: Record<string, number>, coins: number }, note?: string }} data
 */
export const closeDay = (data) => api.post('/day-close', data);

/**
 * GET /api/v1/day-close — closed days of a month and past days with sales not closed.
 * @param {{ branchId?: string, month?: string }} params  month "YYYY-MM"
 */
export const getDayCloses = (params = {}) => api.get('/day-close', { params });

/**
 * POST /api/v1/day-close/:id/approve — owner OKs a manager / cashier close.
 * 409 when it was already decided.
 * @param {string} id
 * @param {{ note?: string }} data
 */
export const approveClose = (id, data = {}) => api.post(`/day-close/${id}/approve`, data);

/**
 * POST /api/v1/day-close/:id/reject — owner sends a close back so the day is
 * counted again. reason is required (≤ 500). 409 when it is not pending.
 * @param {string} id
 * @param {{ reason: string }} data
 */
export const rejectClose = (id, data) => api.post(`/day-close/${id}/reject`, data);

/** GET /api/v1/day-close/pending — closes waiting for the owner, every branch, oldest first (max 50). */
export const getPendingCloses = () => api.get('/day-close/pending');
