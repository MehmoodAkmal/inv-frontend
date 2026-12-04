import { createContext, useContext } from 'react';
import { enqueueSale } from './saleQueue';

/**
 * Queued Counter sales of the signed-in person and the controls to send them.
 * Provided by SaleSyncProvider (mounted once for the whole app, so sales keep
 * sending even after leaving the Counter).
 */
export const SaleSyncContext = createContext({
  queue: [], // this person's queued sales, oldest first
  others: [], // queued on this device by someone else (sent when they sign in)
  waitingCount: 0,
  attentionCount: 0,
  syncing: false,
  syncVersion: 0, // goes up after sales were sent (refresh the catalog then)
  lastSyncedAt: null,
  enqueue: enqueueSale,
  sendNow: async () => null,
  retry: async () => null,
  discard: async () => null,
});

export function useSaleSync() {
  return useContext(SaleSyncContext);
}
