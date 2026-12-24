import api from './api';
import { saveBranchContact } from '../utils/branchContact';
import { signedInAs } from '../utils/session';

/**
 * GET /api/v1/pos/catalog — everything the Counter needs to sell in one branch.
 * @param {{ branchId: string, since?: string }} params  since = serverTime of the last load
 * @param {object} [config] axios options (e.g. timeout)
 *
 * Rejects as cancelled when the person signed out before the answer came: the
 * Counter would otherwise save the catalog again after sign out cleared it.
 */
export async function getPosCatalog(params, config = {}) {
  const asker = signedInAs();
  const res = await api.get('/pos/catalog', { params, ...config });
  if (signedInAs() !== asker) {
    throw Object.assign(new Error('Signed out while loading'), { code: 'ERR_CANCELED' });
  }
  // The Counter's own copy of the catalog does not keep it: receipts read it from here
  saveBranchContact(params.branchId, res?.data?.data?.branch);
  return res;
}
