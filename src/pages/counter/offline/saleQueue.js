import { queueStore } from './db';

/**
 * Sales waiting to be sent to the server, kept in IndexedDB.
 *
 * Entry: {
 *   key            Idempotency-Key, fixed for the life of the sale (also the store key)
 *   soldAt         ISO time the sale really happened
 *   branchId, branchName, userId, organizationId
 *   payload        body for POST /sales (without offline / soldAt)
 *   receipt        what the receipt and "Today's sales" show
 *   status         'waiting' | 'attention' (server refused it: needs a person)
 *   attempts, lastError, lastTriedAt, queuedAt
 * }
 */

const listeners = new Set();
let channel = null;

function getChannel() {
  if (channel || typeof BroadcastChannel === 'undefined') return channel;
  try {
    channel = new BroadcastChannel('inventory-pos-queue');
    channel.onmessage = () => listeners.forEach((fn) => fn());
  } catch {
    channel = null;
  }
  return channel;
}

/** Tell this tab (and other open tabs) that the queue changed. */
function changed() {
  listeners.forEach((fn) => fn());
  try {
    getChannel()?.postMessage('changed');
  } catch {
    // ignore
  }
}

export function subscribeQueue(fn) {
  getChannel();
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** A key for one sale: random, so two devices never clash. */
export function newSaleKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const hex = () => Math.random().toString(16).slice(2, 10);
  return `${Date.now().toString(16)}-${hex()}-${hex()}-${hex()}`;
}

const bySoldAt = (a, b) => String(a.soldAt).localeCompare(String(b.soldAt)) || String(a.queuedAt).localeCompare(String(b.queuedAt));

/** Save a sale to send later. Never overwrites a sale already queued with the same key. */
export async function enqueueSale(entry) {
  if (!entry?.key) throw new Error('A queued sale needs a key');
  const existing = await queueStore.get(entry.key);
  if (existing) return existing;
  const record = {
    status: 'waiting',
    attempts: 0,
    lastError: null,
    lastTriedAt: null,
    queuedAt: new Date().toISOString(),
    ...entry,
  };
  await queueStore.set(entry.key, record);
  changed();
  return record;
}

/** Every queued sale on this device, oldest first. */
export async function listQueue() {
  const all = (await queueStore.values()) ?? [];
  return all.filter(Boolean).sort(bySoldAt);
}

export async function getQueued(key) {
  return queueStore.get(key);
}

export async function updateQueued(key, patch) {
  const current = await queueStore.get(key);
  if (!current) return null;
  const next = { ...current, ...(typeof patch === 'function' ? patch(current) : patch) };
  await queueStore.set(key, next);
  changed();
  return next;
}

export async function removeQueued(key) {
  await queueStore.del(key);
  changed();
}

/** Quantity of each item in queued sales of one branch: { itemId: qty }. */
export function pendingQuantities(entries, branchId) {
  const out = {};
  for (const e of entries ?? []) {
    if (String(e.branchId) !== String(branchId)) continue;
    for (const line of e.payload?.items ?? []) {
      out[line.itemId] = (out[line.itemId] ?? 0) + Number(line.quantity || 0);
    }
  }
  return out;
}
