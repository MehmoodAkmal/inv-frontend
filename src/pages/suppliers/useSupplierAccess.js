import { useAuth } from '../../context/AuthContext';
import { can as canDo } from '../../utils/features';
import { useBranchSelection } from '../../navigation/branchSelection';

/** What the signed-in person may do with suppliers (owner: everything). */
export function useSupplierAccess() {
  const { user, permissions } = useAuth();
  const { branches, selectedBranchId, ownBranch } = useBranchSelection();
  const isOwner = user?.role === 'admin';
  const can = (action) => canDo(user, permissions, 'suppliers', action);
  return {
    isOwner,
    canView: can('view'),
    canCreate: can('create'),
    canEdit: can('edit'),
    canPay: can('pay'),
    canStockIn: isOwner || Boolean(permissions?.stock?.addPurchase),
    branches: branches ?? [],
    activeBranches: (branches ?? []).filter((b) => b.isActive !== false),
    selectedBranchId,
    ownBranch,
  };
}
