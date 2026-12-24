import api from './api';
import { saveNewToken } from '../utils/session';

/**
 * GET /api/v1/account/profile
 * Fetches the currently authenticated user's profile, branch, organization, and employee metadata.
 */
export const getAccountProfile = () => api.get('/account/profile');

/**
 * GET /api/v1/account/subscription
 * The signed-in person's subscription summary:
 * { type, status, subscriptionStart, paidUntil, graceDays, graceEndsOn, accessEndsAt,
 *   daysLeft, graceDaysLeft, blocked }. Still allowed for an owner whose plan ended.
 */
export const getSubscription = () => api.get('/account/subscription');

/**
 * PUT /api/v1/account/profile
 * Updates the current user's name, email, and phone.
 * @param {{ firstName: string, lastName: string, email: string, phone?: string }} data
 */
export const updateAccountProfile = (data) => api.put('/account/profile', data);

/**
 * PUT /api/v1/account/change-password
 * Changes the current user's password after verifying their current password.
 * Every older session ends; the answer brings a new token (data.token), saved
 * here so this device stays signed in.
 * @param {{ currentPassword: string, newPassword: string, confirmPassword: string }} data
 */
export const changePassword = async (data) => {
  const res = await api.put('/account/change-password', data);
  saveNewToken(res.data?.data?.token);
  return res;
};

/**
 * PUT /api/v1/account/organization
 * Admin-only: Updates organization name and currency settings.
 * @param {{ name: string, currency?: { code?: string, symbol?: string }, currencyCode?: string, currencySymbol?: string }} data
 */
export const updateOrganizationSettings = (data) => api.put('/account/organization', data);
