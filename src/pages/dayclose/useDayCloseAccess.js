import { useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { can as canDo } from '../../utils/features';
import { useBranchSelection } from '../../navigation/branchSelection';

/**
 * Who is closing and for which branches:
 * - owner: any active branch (defaults to the top-bar choice, else the first one)
 * - manager / cashier: their own branch only (the server enforces it too)
 */
export function useDayCloseAccess() {
  const { user, permissions } = useAuth();
  const { branches, selectedBranchId, ownBranch } = useBranchSelection();
  const isOwner = user?.role === 'admin';
  const can = (module, action) => canDo(user, permissions, module, action);
  const activeBranches = useMemo(() => (branches ?? []).filter((b) => b.isActive !== false), [branches]);
  const defaultBranchId = isOwner
    ? selectedBranchId !== 'all' && activeBranches.some((b) => String(b._id) === selectedBranchId)
      ? selectedBranchId
      : activeBranches[0]
        ? String(activeBranches[0]._id)
        : ''
    : (ownBranch?.id ?? '');
  const branchName = (id) =>
    (branches ?? []).find((b) => String(b._id) === String(id))?.name ?? (ownBranch?.id === id ? ownBranch.name : '');

  return {
    user,
    isOwner,
    can,
    canClose: can('dayClose', 'close'),
    canHistory: (isOwner || user?.role === 'manager') && can('dayClose', 'view'),
    branches: branches ?? [],
    activeBranches,
    ownBranch,
    defaultBranchId,
    branchName,
  };
}
