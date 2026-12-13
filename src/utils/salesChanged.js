/**
 * A sale (or a return, or a reviewed offline sale) changes money and stock in
 * many places: Home, sales lists, stock levels, reports, branch pages, day
 * close and the setup card. Marking these queries stale makes the ones on
 * screen refetch now and the others when they are next shown, so no extra
 * load on the server for screens nobody is looking at.
 */
export const SALES_CHANGED_KEYS = [
  ['home'],
  ['sales'],
  ['stock'],
  ['reports'],
  ['branches'],
  ['branchPage'],
  ['dayClose'],
  ['setup'],
];

export function refreshAfterSale(qc) {
  SALES_CHANGED_KEYS.forEach((queryKey) => qc?.invalidateQueries({ queryKey }));
}
