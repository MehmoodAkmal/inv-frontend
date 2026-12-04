import { getDayCloses } from '../../services/dayCloseService';
import { unwrap } from '../stock/stockShared';

/**
 * The day-close month list of one branch ('all' = every branch, owner only).
 * Same cache key on the day-close screen, the history and Owner Home, so
 * closing a day refreshes all of them.
 */
export const monthQuery = (branchId, month, { enabled = true } = {}) => ({
  queryKey: ['dayClose', 'month', branchId, month],
  queryFn: () => getDayCloses({ ...(branchId && branchId !== 'all' ? { branchId } : {}), month }).then(unwrap),
  enabled: Boolean(branchId) && enabled,
});
