/** Money or balances changed: Home, and the same till on a branch's page, ask for their numbers again. qc may be missing (no provider). */
export function refreshHome(qc) {
  qc?.invalidateQueries({ queryKey: ['home'] });
  qc?.invalidateQueries({ queryKey: ['branchPage'] });
}
