import { useStockAccess } from '../stock/stockShared';

/** Who may open which bill: the stock in right; staff only the bills of their own branch. */
export function useBillAccess() {
  const access = useStockAccess();
  const { can, isOwner, ownBranch } = access;
  const canOpen = can('stock', 'addPurchase');
  return {
    ...access,
    canOpen,
    canSuppliers: can('suppliers', 'view'),
    canOpenIn: (branchId) => canOpen && (isOwner || (Boolean(branchId) && String(branchId) === String(ownBranch?.id))),
  };
}
