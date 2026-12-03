import { createContext, useContext } from 'react';

export const SELECTED_BRANCH_KEY = 'selectedBranchId';

export const BranchSelectionContext = createContext({
  branches: [],
  selectedBranchId: 'all',
  setSelectedBranchId: () => {},
  ownBranch: null,
});

/**
 * The branch chosen in the top bar. Owners: 'all' or a branch id.
 * Managers / cashiers: always their own branch (ownBranch).
 * Pages are not wired to this yet (Phase 2 only adds the shell).
 */
export function useBranchSelection() {
  return useContext(BranchSelectionContext);
}

export function readStoredBranch() {
  try {
    return window.localStorage.getItem(SELECTED_BRANCH_KEY) || 'all';
  } catch {
    return 'all';
  }
}

export function storeBranch(id) {
  try {
    window.localStorage.setItem(SELECTED_BRANCH_KEY, id);
  } catch {
    // ignore — selection still works for this visit
  }
}

/** The signed-in user's own branch as { id, name } (name may be empty). */
export function ownBranchOf(user) {
  const b = user?.branchId;
  if (!b) return null;
  if (typeof b === 'object')
    return { id: String(b._id ?? b.id ?? ''), name: b.name ?? user.branchName ?? '' };
  return { id: String(b), name: user.branchName ?? '' };
}
