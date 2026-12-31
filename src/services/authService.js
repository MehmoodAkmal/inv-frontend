import api from './api';

/**
 * POST /api/v1/login
 * @param {{ email: string, password: string }} credentials
 * The returned user has `mustChangePassword: true` until the owner replaces
 * the temporary password the Smart Counter POS team gave them.
 */
export const login = (credentials) => api.post('/login', credentials);
