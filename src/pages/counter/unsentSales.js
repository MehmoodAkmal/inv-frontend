/**
 * Unsent Counter sales kept on this device, for the screens that warn about
 * them. Only reads the queue (useSaleSync); sending stays in counter/offline.
 */

export const needsAttention = (entry) => entry?.status === 'attention';

/**
 * Other people's unsent sales, of the signed-in person's own shop only. A
 * shared device can also hold sales of another shop: those are never counted.
 */
export function othersInShop(others, user) {
  const shop = user?.organizationId ? String(user.organizationId) : null;
  if (!shop) return [];
  return (others ?? []).filter((e) => e?.organizationId && String(e.organizationId) === shop);
}

/**
 * One row per person, oldest sale first:
 *   [{ userId, name, count, attention, branches: [name], since }]
 * name is '' for sales saved before the app kept the seller's name.
 */
export function bySeller(entries) {
  const people = new Map();
  for (const e of entries ?? []) {
    const id = String(e.userId ?? '');
    const p = people.get(id) ?? { userId: id, name: '', count: 0, attention: 0, branches: [], since: e.soldAt };
    p.name = e.userName || p.name;
    p.count += 1;
    if (needsAttention(e)) p.attention += 1;
    if (e.branchName && !p.branches.includes(e.branchName)) p.branches.push(e.branchName);
    if (String(e.soldAt) < String(p.since)) p.since = e.soldAt;
    people.set(id, p);
  }
  return [...people.values()];
}
