import { catalogStore } from './db';

/**
 * The Counter's copy of GET /pos/catalog for one branch, kept in IndexedDB.
 *
 * Shape: { organizationId, branchId, serverTime, fetchedAt, currency,
 *          items: { [id]: item }, categories: [], customers: { [id]: customer } }
 *
 * items[id].stock is the best local guess: the server's number, minus sales
 * still waiting to be sent, minus sales made since the last refresh.
 */

export const catalogKey = (organizationId, branchId) => `${organizationId || 'org'}:${branchId}`;

export async function readCatalog(organizationId, branchId) {
  if (!branchId) return null;
  return (await catalogStore.get(catalogKey(organizationId, branchId))) ?? null;
}

export async function writeCatalog(catalog) {
  await catalogStore.set(catalogKey(catalog.organizationId, catalog.branchId), catalog);
  return catalog;
}

const byId = (list) => Object.fromEntries((list ?? []).map((x) => [String(x.id), x]));

/**
 * Merge a server answer into the cached catalog.
 * Full answer (or nothing cached): replaces everything. Delta answer: replaces
 * the items/customers it lists and drops the deactivated ones.
 * pending = { itemId: qty } still waiting to be sent: taken off the server's stock.
 */
export function mergeCatalog(prev, data, { organizationId, pending = {}, now = Date.now() } = {}) {
  const fresh = (list) =>
    (list ?? []).map((i) => ({ ...i, stock: Number(i.stock ?? 0) - Number(pending[i.id] ?? 0) }));
  const full = data.full !== false || !prev;
  const items = full ? byId(fresh(data.items)) : { ...prev.items, ...byId(fresh(data.items)) };
  const customers = full ? byId(data.customers) : { ...prev.customers, ...byId(data.customers) };

  if (!full && data.deactivated) {
    for (const id of data.deactivated.items ?? []) delete items[id];
    for (const id of data.deactivated.customers ?? []) delete customers[id];
  }

  return {
    organizationId: organizationId ?? prev?.organizationId ?? null,
    branchId: String(data.branchId ?? prev?.branchId),
    serverTime: data.serverTime ?? prev?.serverTime ?? null,
    fetchedAt: now,
    currency: data.currency ?? prev?.currency ?? null,
    items,
    categories: data.categories ?? prev?.categories ?? [],
    customers,
  };
}

/**
 * After a sale (sent or queued): lower the stock of what was sold and, for a
 * credit sale, raise the customer's balance by what they still owe.
 */
export function applySaleToCatalog(catalog, { items = [], customerId = null, owed = 0 } = {}) {
  if (!catalog) return catalog;
  const nextItems = { ...catalog.items };
  for (const line of items) {
    const current = nextItems[line.itemId];
    if (current) nextItems[line.itemId] = { ...current, stock: Number(current.stock ?? 0) - Number(line.quantity || 0) };
  }
  const nextCustomers = { ...catalog.customers };
  if (customerId && owed > 0 && nextCustomers[customerId]) {
    const c = nextCustomers[customerId];
    nextCustomers[customerId] = { ...c, balance: Math.round((Number(c.balance ?? 0) + owed) * 100) / 100 };
  }
  return { ...catalog, items: nextItems, customers: nextCustomers };
}

/** Add (or replace) one customer, e.g. right after "Add customer". */
export function addCustomerToCatalog(catalog, customer) {
  if (!catalog || !customer?.id) return catalog;
  return { ...catalog, customers: { ...catalog.customers, [customer.id]: customer } };
}
