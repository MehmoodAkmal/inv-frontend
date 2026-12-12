import { createContext, useContext, useMemo } from 'react';

export const SELECTED_BRANCH_KEY = 'selectedBranchId';

export const BranchSelectionContext = createContext({
  branches: [],
  branchesStatus: 'ready',
  selectedBranchId: 'all',
  setSelectedBranchId: () => {},
  ownBranch: null,
  reloadBranches: () => {},
});

/**
 * The branch chosen in the top bar. Owners: 'all' or a branch id.
 * Managers / cashiers: always their own branch (ownBranch).
 */
export function useBranchSelection() {
  return useContext(BranchSelectionContext);
}

/**
 * How many ACTIVE branches the shop has, and whether multi-branch screens
 * (transfers, branch results, "All branches") should show.
 * - loading: neither multi nor single, so nothing appears and then vanishes.
 * - error: fail open (treated as multi-branch), like before this rule existed.
 */
export function branchCountState(branches = [], status = 'ready') {
  const list = Array.isArray(branches) ? branches : [];
  const activeBranches = list.filter((b) => b.isActive !== false);
  const isLoading = status === 'loading';
  return {
    activeBranches,
    activeCount: activeBranches.length,
    isLoading,
    isMultiBranch: status === 'error' || (!isLoading && activeBranches.length >= 2),
    isSingleBranch: status === 'ready' && activeBranches.length < 2,
  };
}

/** branchCountState() for the branches loaded by BranchSelectionProvider. */
export function useBranchCount() {
  const { branches, branchesStatus = 'ready' } = useBranchSelection();
  return useMemo(() => branchCountState(branches, branchesStatus), [branches, branchesStatus]);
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
