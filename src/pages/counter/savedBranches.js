import { useEffect, useState } from 'react';
import { readCatalog } from './offline/catalogCache';

/**
 * The shop's open branches ([{ _id, name }]) as last seen online, kept so the
 * Counter can offer them offline. One list per shop: another owner may sign in
 * on the same browser.
 */
export const savedBranchesKey = (organizationId) => `dp.counterBranches.${organizationId || 'org'}`;

/** One list for the whole browser, whoever it belonged to: how older versions kept it. */
export const OLD_BRANCHES_KEY = 'counterBranches';

const NONE = [];

function read(key) {
  try {
    const list = JSON.parse(window.localStorage.getItem(key) ?? '[]');
    return Array.isArray(list) ? list.filter((b) => b?._id) : NONE;
  } catch {
    return NONE;
  }
}

export function saveBranches(organizationId, branches) {
  try {
    window.localStorage.setItem(savedBranchesKey(organizationId), JSON.stringify(branches));
    window.localStorage.removeItem(OLD_BRANCHES_KEY);
  } catch {
    // storage full or blocked: the branches just aren't there offline
  }
}

/**
 * { branches, checking } saved for this shop. An old list does not say whose it
 * is, so only its branches with a product list saved for THIS shop count (the
 * others have nothing to sell offline anyway). That look-up takes a moment:
 * `checking`. needed = false: the live list is here, nothing to look up.
 * picked: a chosen branch id, looked up too when there is no list at all.
 */
export function useSavedBranches({ organizationId, needed, picked }) {
  const own = needed ? read(savedBranchesKey(organizationId)) : NONE;
  let unsure = NONE;
  if (needed && !own.length) {
    unsure = read(OLD_BRANCHES_KEY);
    if (!unsure.length && picked) unsure = [{ _id: picked, name: '' }];
  }
  const question = unsure.length ? JSON.stringify([organizationId ?? '', unsure]) : null;
  const [answer, setAnswer] = useState({ question: null, branches: NONE });

  useEffect(() => {
    if (!question) return undefined;
    let alive = true;
    const list = JSON.parse(question)[1];
    Promise.all(list.map((b) => readCatalog(organizationId, b._id).catch(() => null))).then((catalogs) => {
      if (alive) setAnswer({ question, branches: list.filter((_b, i) => catalogs[i]) });
    });
    return () => {
      alive = false;
    };
  }, [question, organizationId]);

  if (!question) return { branches: own, checking: false };
  return answer.question === question ? { branches: answer.branches, checking: false } : { branches: NONE, checking: true };
}
