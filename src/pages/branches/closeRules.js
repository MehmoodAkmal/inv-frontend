/**
 * Close-a-branch rules, from GET /branches/:id/close-check and the 409 that
 * DELETE /branches/:id gives when something changed in between.
 * A blocker is { code, text, count?, amount?, quantity?, accounts? }.
 */

/** Where to go to fix each blocker (a link under the line), or null. */
export const BLOCKER_LINKS = {
  STOCK: '/stock',
  TRANSFERS_IN_TRANSIT: '/stock/transfers',
  PENDING_DAY_CLOSE: '/day-close',
  CASH_IN_DRAWER: '/day-close',
  MONEY_ACCOUNTS: '/accounts/moves',
};

/** The close-check answer as { canClose, blockers, warnings } (safe when the body is odd). */
export function readCloseCheck(res) {
  const d = res?.data?.data ?? res?.data ?? {};
  const blockers = Array.isArray(d.blockers) ? d.blockers : [];
  const warnings = Array.isArray(d.warnings) ? d.warnings : [];
  return { canClose: d.canClose === true && blockers.length === 0, blockers, warnings };
}

/** The blockers and warnings from a refused close (409 BUSINESS_RULE, reason BRANCH_NOT_EMPTY), or null. */
export function blockedByServer(err) {
  const data = err?.response?.data;
  if (err?.response?.status !== 409 || data?.reason !== 'BRANCH_NOT_EMPTY') return null;
  return {
    canClose: false,
    blockers: Array.isArray(data.blockers) ? data.blockers : [],
    warnings: Array.isArray(data.warnings) ? data.warnings : [],
  };
}

/** i18n values for a blocker or warning line. Amounts are formatted by the caller. */
export const lineValues = (item, fmt) => ({
  count: item.count ?? 0,
  quantity: Number(item.quantity ?? 0),
  amount: fmt(item.amount ?? 0),
});
