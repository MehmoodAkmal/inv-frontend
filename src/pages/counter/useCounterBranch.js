import { useEffect, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useBranchSelection } from '../../navigation/branchSelection';
import { useOnline } from './offline/connectivity';
import { saveBranches, useSavedBranches } from './savedBranches';

/**
 * The branch the Counter sells for.
 * Owner: the top-bar branch; "All branches" is not allowed here, so the owner
 * must pick one (picking it also sets the top bar). An owner with a single
 * open branch sells for it straight away (derived only; the top bar keeps
 * 'all'). Staff: their own branch.
 * The branches are remembered so the Counter can offer them offline. A top-bar
 * branch that is not among them (closed, or of another shop used in this
 * browser before) does not count.
 */
export function useCounterBranch() {
  const { user } = useAuth();
  const { branches, branchesStatus, selectedBranchId, setSelectedBranchId, ownBranch } = useBranchSelection();
  const online = useOnline();
  const organizationId = user?.organizationId;
  const isOwner = user?.role === 'admin';

  const live = useMemo(
    () => (branches ?? []).filter((b) => b.isActive !== false).map((b) => ({ _id: String(b._id), name: b.name })),
    [branches]
  );

  useEffect(() => {
    if (live.length) saveBranches(organizationId, live);
  }, [live, organizationId]);

  const chosen = isOwner && selectedBranchId && selectedBranchId !== 'all' ? String(selectedBranchId) : null;
  const saved = useSavedBranches({ organizationId, needed: !live.length, picked: chosen });
  const list = live.length ? live : saved.branches;
  const picked = list.some((b) => b._id === chosen) ? chosen : null;
  const branchId = isOwner ? (picked ?? (list.length === 1 ? list[0]._id : null)) : (ownBranch?.id ?? null);
  const branchName = list.find((b) => b._id === branchId)?.name || (!isOwner ? ownBranch?.name : '') || '';

  return {
    isOwner,
    branchId,
    branchName,
    branches: list,
    // Nothing to choose with one branch: show its name, not a picker.
    multiBranch: list.length >= 2,
    // First load with nothing saved yet: wait instead of flashing the branch chooser.
    // Offline the list is not coming, so the chooser says to connect once.
    loading: list.length === 0 && (saved.checking || (branchesStatus === 'loading' && online)),
    choose: (id) => setSelectedBranchId(id),
  };
}
