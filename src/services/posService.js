import api from './api';
import { saveBranchContact } from '../utils/branchContact';
import { signedInAs } from '../utils/session';
import { isShortCopy, noteShortCopy } from './catalogForm';

// A server from before Phase 11 refuses `customers`: don't ask it that way every time
const ASK_AGAIN_MS = 10 * 60_000;
let plainUntil = 0;

/** For tests: forget that the server is an older one. */
export const resetPosCatalog = () => {
  plainUntil = 0;
};

const get = async (params, config, asker) => {
  let res;
  let failure = null;
  try {
    res = await api.get('/pos/catalog', { params, ...config });
  } catch (err) {
    failure = err;
  }
  if (signedInAs() !== asker) {
    throw Object.assign(new Error('Signed out while loading'), { code: 'ERR_CANCELED' });
  }
  if (failure) throw failure;
  return res;
};

/** Ask with customers=short; an older server that refuses it (400) is asked the old way. */
async function getShort(params, config, asker) {
  if (Date.now() < plainUntil) return get(params, config, asker);
  try {
    return await get({ ...params, customers: 'short' }, config, asker);
  } catch (err) {
    if (err?.response?.status !== 400) throw err;
    const res = await get(params, config, asker);
    plainUntil = Date.now() + ASK_AGAIN_MS;
    return res;
  }
}

/**
 * GET /api/v1/pos/catalog — everything the Counter needs to sell in one branch.
 * @param {{ branchId: string, since?: string }} params  since = serverTime of the last load
 * @param {object} [config] axios options (e.g. timeout)
 *
 * Customers of other branches come in the short form (no phone, no balance).
 * A copy saved in the old form can't be completed with changes only, because it
 * would keep their phones and balances. So when the server answers a `since`
 * in the short form and that copy is not known to be short, the whole list is
 * loaded here, once, and given instead: the Counter then replaces its copy in
 * one step. When that second load fails, the changes are given: the Counter keeps
 * everything it has, stock and prices are fresh, and the next refresh tries again.
 *
 * Rejects as cancelled when the person signed out before the answer came: the
 * Counter would otherwise save the catalog again after sign out cleared it.
 */
export async function getPosCatalog(params, config = {}) {
  const asker = signedInAs();
  const isShort = (answer) => answer?.data?.data?.customersForm === 'short';
  let res = await getShort(params, config, asker);
  let complete = !params.since || res?.data?.data?.full === true || isShortCopy(params.branchId, params.since);

  if (isShort(res) && !complete) {
    const whole = { ...params };
    delete whole.since;
    try {
      res = await getShort(whole, config, asker);
      complete = true;
    } catch (err) {
      if (signedInAs() !== asker) throw err;
    }
  }
  if (isShort(res) && complete) noteShortCopy(params.branchId, res.data.data.serverTime);
  // The Counter's own copy of the catalog does not keep it: receipts read it from here
  saveBranchContact(params.branchId, res?.data?.data?.branch);
  return res;
}
