import { useAuth } from '../context/AuthContext';

/**
 * Who may see what the shop paid for its goods (cost prices, margins, "Cost
 * at sale", batch numbers, stock value). The same rule as the server
 * (backend/src/utils/costVisibility.js): the owner, or anyone with the
 * "Stock in" right (stock.addPurchase) or the "Profit and loss" report right
 * (reports.profitLoss). The server removes the cost fields for everyone else.
 */
export function canSeeCostFor(user, permissions) {
  if (user?.role === 'admin' || user?.role === 'superAdmin') return true;
  return Boolean(permissions?.stock?.addPurchase) || Boolean(permissions?.reports?.profitLoss);
}

export function useCanSeeCost() {
  const { user, permissions } = useAuth();
  return canSeeCostFor(user, permissions);
}

export default useCanSeeCost;
