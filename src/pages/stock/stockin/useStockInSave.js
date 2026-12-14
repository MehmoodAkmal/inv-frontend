import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { addStock } from '../../../services/stockService';
import { unwrap } from '../stockShared';
import { stockInAfterClose } from '../../dayclose/afterCloseNotice';

/**
 * Saves stock-in lines one by one (POST /stock/add per line) and reports
 * progress. Stops at the first failure so nothing is sent twice: the caller
 * gets which lines were saved and the error of the one that failed.
 */
export function useStockInSave() {
  const qc = useQueryClient();
  const [progress, setProgress] = useState(null); // { done, total } while saving

  const refresh = () => {
    for (const key of ['stock', 'items', 'suppliers', 'reports', 'home']) qc.invalidateQueries({ queryKey: [key] });
  };

  const run = async (requests) => {
    const saved = [];
    setProgress({ done: 0, total: requests.length });
    for (let i = 0; i < requests.length; i += 1) {
      try {
        saved.push(await addStock(requests[i]).then(unwrap));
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

  return { run, progress, saving: Boolean(progress) };
}
