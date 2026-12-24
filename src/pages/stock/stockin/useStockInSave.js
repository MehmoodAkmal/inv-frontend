import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { createPurchase } from '../../../services/purchaseService';
import { isRetryable } from '../../../utils/network';
import { refreshAfterBill } from '../../purchases/purchaseQueries';
import { isMissingRoute } from '../../purchases/purchaseRules';
import { sendStockIn } from './sendStockIn';
import { stockInAfterClose } from '../../dayclose/afterCloseNotice';

/**
 * Saves a stock in.
 *
 * saveBill(body, key): the whole bill in one request (POST /purchases), sent
 * once more with the same key when the answer was lost. Gives { data },
 * { error } or { noBills: true } when the server does not know bills yet
 * (during a release). Then run() saves the lines one by one as before.
 *
 * The two ways are never mixed on one form, or something could be added twice:
 *  - after a line was sent, the rest of the form also goes line by line;
 *  - after a bill whose answer was lost, nothing is sent line by line: { error, updating: true }.
 * startOver() ends that memory: for the next form, or a new key.
 *
 * run(requests, keys): one POST /stock/add per line, each with its own key.
 * Stops at the first failure: the caller gets which lines were saved and the
 * error of the one that failed.
 */
export function useStockInSave() {
  const qc = useQueryClient();
  const [progress, setProgress] = useState(null); // { done, total } while saving
  const byLine = useRef(false);
  const unsure = useRef(false); // a bill was sent and no answer came

  const refresh = () => refreshAfterBill(qc);

  const saveBill = async (body, idempotencyKey) => {
    if (byLine.current) return { noBills: true };
    setProgress({ done: 0, total: 1 });
    const send = async (...args) => {
      try {
        return await createPurchase(...args);
      } catch (error) {
        if (isRetryable(error)) unsure.current = true;
        throw error;
      }
    };
    try {
      const data = await sendStockIn(body, { idempotencyKey, send });
      refresh();
      return { data };
    } catch (error) {
      if (!isMissingRoute(error)) return { error };
      if (unsure.current) return { error, updating: true };
      return { noBills: true };
    } finally {
      setProgress(null);
    }
  };

  const run = async (requests, keys = []) => {
    byLine.current = true;
    const saved = [];
    setProgress({ done: 0, total: requests.length });
    for (let i = 0; i < requests.length; i += 1) {
      try {
        saved.push(await sendStockIn(requests[i], { idempotencyKey: keys[i] }));
        setProgress({ done: i + 1, total: requests.length });
      } catch (error) {
        setProgress(null);
        if (saved.length) refresh();
        return { savedCount: saved.length, failedIndex: i, error, afterDayClose: saved.some(stockInAfterClose) };
      }
    }
    setProgress(null);
    refresh();
    return { savedCount: saved.length, failedIndex: null, error: null, afterDayClose: saved.some(stockInAfterClose) };
  };

  const startOver = () => {
    byLine.current = false;
    unsure.current = false;
  };

  return { saveBill, run, refresh, startOver, progress, saving: Boolean(progress) };
}
