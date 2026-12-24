import { useCallback, useEffect, useRef, useState } from 'react';
import { getCustomerToCollect, getCustomers, lookupCustomers } from '../../services/customerService';
import { useServerList } from '../../utils/useServerList';
import { asCollectRow, isLongEnough, isNotShared, searchCustomers } from './collectRules';
import { payableCustomers } from './paymentRules';

// Someone switched off may still owe money (older records): it can be collected too
const WITH_SWITCHED_OFF = { includeInactive: true };
const MAX_ROWS = 20;

/**
 * Search the customers of the whole shop: 300 ms after the last letter, late
 * answers dropped. An older server has no lookup (404): the customer list is
 * loaded once and searched on the device, as before. `knownRows` are the
 * customers already on the page, for someone who may not see that list.
 */
export function useCustomerLookup(knownRows = []) {
  const { text, setText, search, startRequest } = useServerList();
  const [answer, setAnswer] = useState({ search: '', rows: [], error: null });
  const [attempt, setAttempt] = useState(0);
  const oldList = useRef(null);
  const known = useRef(knownRows);
  useEffect(() => {
    known.current = knownRows;
  }, [knownRows]);

  useEffect(() => {
    const isCurrent = startRequest();
    if (!isLongEnough(search)) return;

    const find = async () => {
      if (!oldList.current) {
        try {
          return (await lookupCustomers(search)).data.data ?? [];
        } catch (err) {
          if (err?.response?.status !== 404) throw err;
        }
        oldList.current = getCustomers(WITH_SWITCHED_OFF)
          .then((r) => r.data.data ?? [])
          .catch((err) => {
            if (err?.response?.status === 403) return [];
            oldList.current = null;
            throw err;
          });
      }
      const list = payableCustomers(await oldList.current, known.current);
      return searchCustomers(list, search).slice(0, MAX_ROWS).map(asCollectRow);
    };

    find()
      .then((rows) => isCurrent() && setAnswer({ search, rows, error: null }))
      .catch((error) => isCurrent() && setAnswer({ search, rows: [], error }));
  }, [search, attempt, startRequest]);

  const typed = text.trim();
  const enough = isLongEnough(typed);
  const answered = enough && answer.search === typed;
  return {
    text,
    setText,
    rows: answered ? answer.rows : [],
    failed: answered && Boolean(answer.error),
    searching: enough && !answered,
    answered: answered && !answer.error,
    tooShort: typed !== '' && !enough,
    retry: () => {
      setAnswer({ search: '', rows: [], error: null });
      setAttempt((n) => n + 1);
    },
  };
}

/**
 * The balance of the customer picked (a lookup row, or null), read fresh from
 * the server. Until the answer is here, or when an older server has no such
 * route, it is the balance the row came with; null = not known, so no amount
 * can be typed yet. balanceAt says when the server read it.
 */
export function useBalanceToCollect(row) {
  const id = row?._id ?? null;
  const [answer, setAnswer] = useState({ id: null, data: null, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!id) return undefined;
    let wanted = true;
    getCustomerToCollect(id)
      .then((r) => wanted && setAnswer({ id, data: r.data.data, error: null }))
      .catch((error) => wanted && setAnswer((prev) => ({ id, data: prev.id === id ? prev.data : null, error })));
    return () => {
      wanted = false;
    };
  }, [id, attempt]);

  const refresh = useCallback(() => {
    setAnswer((prev) => ({ ...prev, error: null }));
    setAttempt((n) => n + 1);
  }, []);

  const mine = answer.id === id && id !== null ? answer : { data: null, error: null };
  const balance = mine.data?.currentBalance ?? row?.currentBalance ?? null;
  const notShared = isNotShared(mine.error);
  return {
    balance: notShared ? null : balance,
    balanceAt: mine.data?.balanceAt ?? null,
    branch: mine.data?.branch ?? row?.branch ?? null,
    notShared,
    failed: Boolean(mine.error) && !notShared && balance === null,
    refresh,
  };
}
