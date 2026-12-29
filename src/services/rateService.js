import api from './api';
import { SAVE_MS } from '../utils/requestLimits';

/** GET /api/v1/rates — owner only: today's rate of every daily-rate product. */
export const getRates = () => api.get('/rates');

/**
 * PUT /api/v1/rates — owner only.
 * It needs no Idempotency-Key: sending the same rates twice changes nothing
 * the second time, so giving up after a while and trying again is safe.
 * @param {{ itemId: string, rate: number, lastRate: number }[]} rates
 */
export const saveRates = (rates) => api.put('/rates', { rates }, { timeout: SAVE_MS });

/**
 * GET /api/v1/rates/history — owner only, newest first.
 * @param {{ itemId?: string, before?: string, limit?: number }} params
 */
export const getRateHistory = (params = {}) => api.get('/rates/history', { params });
