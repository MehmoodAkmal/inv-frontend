import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { sendStockIn } from './sendStockIn';
import { stockInAfterClose } from '../../dayclose/afterCloseNotice';

/**
 * Saves stock-in lines one by one (POST /stock/add per line) and reports
 * progress. Each line has its own Idempotency-Key (made with the
 * line, kept between presses of Save) and is retried once on a
 * network failure with the same key (see sendStockIn), so a slow first save
 * can never add the stock twice. Stops at the first failure: the caller gets
 * which lines were saved and the error of the one that failed.
 */
export function useStockInSave() {
  const qc = useQueryClient();
  const [progress, setProgress] = useState(null); // { done, total } while saving

  const refresh = () => {
    for (const key of ['stock', 'items', 'suppliers', 'reports', 'home']) qc.invalidateQueries({ queryKey: [key] });
  };

  const run = async (requests, keys = []) => {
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

  return { run, refresh, progress, saving: Boolean(progress) };
}
