import { useMemo } from 'react';
import { branchColorClass } from '../../design-system';
import { useStockAccess } from './stockShared';

/** Branch columns for the table: every active branch, the chosen one, or the user's own. */
export function useStockColumns() {
  const access = useStockAccess();
  const { isOwner, branchId, branches, activeBranches, ownBranch } = access;
  const columns = useMemo(() => {
    const color = (id) => branchColorClass(id, branches);
    if (isOwner && branchId === 'all') {
      return activeBranches.map((b) => ({ id: String(b._id), name: b.name, colorClass: color(String(b._id)) }));
    }
    const id = isOwner ? branchId : ownBranch?.id;
    if (!id || id === 'all') return [];
    const name = branches.find((b) => String(b._id) === id)?.name || ownBranch?.name || '';
    return [{ id, name, colorClass: color(id) }];
  }, [isOwner, branchId, branches, activeBranches, ownBranch]);
  return { ...access, columns };
}

