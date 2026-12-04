import { useEffect, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useBranchSelection } from '../../navigation/branchSelection';

const BRANCHES_KEY = 'counterBranches';

function readSaved() {
  try {
    const list = JSON.parse(window.localStorage.getItem(BRANCHES_KEY) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/**
 * The branch the Counter sells for.
 * Owner: the top-bar branch; "All branches" is not allowed here, so the owner
 * must pick one (picking it also sets the top bar). Staff: their own branch.
 * Branch names are remembered so the Counter can show them offline.
 */
export function useCounterBranch() {
  const { user } = useAuth();
  const { branches, selectedBranchId, setSelectedBranchId, ownBranch } = useBranchSelection();
  const isOwner = user?.role === 'admin';

  const live = useMemo(
    () => (branches ?? []).filter((b) => b.isActive !== false).map((b) => ({ _id: String(b._id), name: b.name })),
    [branches]
  );

  useEffect(() => {
    if (!live.length) return;
    try {
      window.localStorage.setItem(BRANCHES_KEY, JSON.stringify(live));
    } catch {
      // ignore
    }
  }, [live]);

  const list = live.length ? live : readSaved();
  const branchId = isOwner
    ? selectedBranchId && selectedBranchId !== 'all'
      ? String(selectedBranchId)
      : null
    : (ownBranch?.id ?? null);
  const branchName = list.find((b) => b._id === branchId)?.name || (!isOwner ? ownBranch?.name : '') || '';

  return {
    isOwner,
    branchId,
    branchName,
    branches: list,
    choose: (id) => setSelectedBranchId(id),
  };
}
