/**
 * The branch's name, address and phone for printed papers, kept on this device
 * so a receipt has them offline too. GET /pos/catalog brings them (every time
 * it is asked, so a changed phone is right again within minutes).
 */
const keyOf = (branchId) => `dp.branchContact.${branchId}`;

/** { name, address, phone }, all '' when nothing is known. */
export function branchContactOf(branch) {
  return { name: branch?.name || '', address: branch?.address || '', phone: branch?.phone || '' };
}

export function saveBranchContact(branchId, branch) {
  if (!branchId || !branch) return; // an older server sends no branch
  try {
    window.localStorage.setItem(keyOf(branchId), JSON.stringify(branchContactOf(branch)));
  } catch {
    // storage full or blocked: the receipt just has no address offline
  }
}

export function readBranchContact(branchId) {
  try {
    return branchContactOf(JSON.parse(window.localStorage.getItem(keyOf(branchId))));
  } catch {
    return branchContactOf(null);
  }
}
