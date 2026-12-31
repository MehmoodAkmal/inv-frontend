import { getDayCloses, getPendingCloses } from '../../services/dayCloseService';
import { unwrap } from '../stock/stockShared';

/**
 * The day-close month list of one branch ('all' = every branch, owner only).
 * Same cache key on the day-close screen, the history and Owner Home, so
 * closing a day refreshes all of them. staleTime is only passed by the
 * "today in each branch" list (other branches close from other devices).
 */
export const monthQuery = (branchId, month, { enabled = true, staleTime } = {}) => ({
  queryKey: ['dayClose', 'month', branchId, month],
  queryFn: () => getDayCloses({ ...(branchId && branchId !== 'all' ? { branchId } : {}), month }).then(unwrap),
  enabled: Boolean(branchId) && enabled,
  ...(staleTime !== undefined ? { staleTime } : {}),
});

/**
 * Closes waiting for the owner's OK, every branch, oldest first (owner only).
 * Under 'dayClose' so closing, approving or sending back refreshes it.
 */
export const pendingQuery = ({ enabled = true } = {}) => ({
  queryKey: ['dayClose', 'pending'],
  queryFn: () => getPendingCloses().then(unwrap).then((d) => d?.closes ?? []),
  enabled,
  staleTime: 60_000,
});

/** After a close is approved or sent back: the day-close screens, Home and the branch page show it. */
export const DECISION_CHANGED_KEYS = [['dayClose'], ['home'], ['branchPage']];

export function refreshAfterDecision(qc) {
  DECISION_CHANGED_KEYS.forEach((queryKey) => qc?.invalidateQueries({ queryKey }));
}
