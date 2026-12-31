/** Money or balances changed: Home asks for its numbers again. qc may be missing (no provider). */
export function refreshHome(qc) {
  qc?.invalidateQueries({ queryKey: ['home'] });
}
