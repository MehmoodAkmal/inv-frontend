/** Everything on screen that a new undo entry changes. */
const refresh = (qc, keys) => Promise.all(keys.map((key) => qc.invalidateQueries({ queryKey: [key] })));

export const refreshAfterPaymentUndo = (qc) =>
  refresh(qc, ['customers', 'payments', 'sales', 'dayClose', 'moneyAccounts', 'ledger', 'reports', 'home', 'branchPage']);

export const refreshAfterStockUndo = (qc) =>
  refresh(qc, ['purchases', 'stock', 'items', 'stockCount', 'stockCounts', 'suppliers', 'ledger', 'reports', 'home']);
