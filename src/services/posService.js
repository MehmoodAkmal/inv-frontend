import api from './api';
import { saveBranchContact } from '../utils/branchContact';
import { signedInAs } from '../utils/session';
import { isOpenCopy, isShortCopy, noteOpenCopy, noteShortCopy } from './catalogForm';

// What an older server may refuse (400), from the oldest form to the newest.
// `customers` stays before `prices`: the server names the first one it does not know.
const FORMS = [{}, { customers: 'short' }, { customers: 'short', prices: 'open' }];
const NEWEST = FORMS.length - 1;
// Once an older form was needed, don't ask the newer way every time
const ASK_AGAIN_MS = 10 * 60_000;
let olderForm = NEWEST;
let olderUntil = 0;

/** For tests: forget that the server is an older one. */
export const resetPosCatalog = () => {
  olderUntil = 0;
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

/**
 * Ask in the newest form. A server that refuses it (400) is asked again without
 * `prices`, and without `customers` only when it refuses that too: customers'
 * phones of other branches come only from a server that knows no other way.
 */
async function getNewest(params, config, asker) {
  let form = Date.now() < olderUntil ? olderForm : NEWEST;
  let refused = false;
  for (;;) {
    try {
      const res = await get({ ...params, ...FORMS[form] }, config, asker);
      if (refused) {
        olderForm = form;
        olderUntil = Date.now() + ASK_AGAIN_MS;
      }
      return res;
    } catch (err) {
      if (err?.response?.status !== 400 || form === 0) throw err;
      refused = true;
      form = String(err.response.data?.message).includes('"customers"') ? 0 : form - 1;
    }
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
 * one step. Products with an open price work the same way: a copy saved by an
 * older app has none of those without a usual price. When that second load
 * fails, the changes are given: the Counter keeps everything it has, stock and prices are fresh, and the next refresh tries again.
 *
 * Rejects as cancelled when the person signed out before the answer came: the
 * Counter would otherwise save the catalog again after sign out cleared it.
 */
export async function getPosCatalog(params, config = {}) {
  const asker = signedInAs();
  const { branchId, since } = params;
  let res = await getNewest(params, config, asker);
  let whole = !since || res?.data?.data?.full === true;
  const isShort = () => res?.data?.data?.customersForm === 'short';
  const isOpen = () => res?.data?.data?.pricesForm === 'open';
  const shortDone = () => whole || isShortCopy(branchId, since);
  const openDone = () => whole || isOpenCopy(branchId, since);

  if ((isShort() && !shortDone()) || (isOpen() && !openDone())) {
    const all = { ...params };
    delete all.since;
    try {
      res = await getNewest(all, config, asker);
      whole = true;
    } catch (err) {
      if (signedInAs() !== asker) throw err;
    }
  }
  if (isShort() && shortDone()) noteShortCopy(branchId, res.data.data.serverTime);
  if (isOpen() && openDone()) noteOpenCopy(branchId, res.data.data.serverTime);
  // The Counter's own copy of the catalog does not keep it: receipts read it from here
  saveBranchContact(params.branchId, res?.data?.data?.branch);
  return res;
}
