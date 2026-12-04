import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { createSale } from '../../services/saleService';
import { errorMessage } from '../stock/stockShared';
import { buildSalePayload, cashChange, checkoutProblem, creditSplit } from './cartMath';
import { isNoResponse, isOnline, markReachable } from './offline/connectivity';
import { newSaleKey } from './offline/saleQueue';
import { receiptFromCart } from './receipt';

const ONLINE_TIMEOUT_MS = 12_000;
// The server could not be reached through the proxy: same as no answer.
const GATEWAY = [502, 503, 504];

/**
 * "Take payment". Online: POST /sales with this sale's Idempotency-Key.
 * Offline, or when the request gets no answer: the sale is queued (same key,
 * so a request that did reach the server is never recorded twice) and treated
 * as done. A refusal from the server (e.g. not enough stock) keeps the cart.
 */
export function useCheckout({ user, branchId, branchName, cart, dispatch, totals, customers, applySale, enqueue, refresh }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const attemptRef = useRef(null); // { cart, key }: the same cart retried keeps its key
  const problem = checkoutProblem({ lines: cart.lines, branchId, totals, payment: cart.payment });

  const takePayment = async () => {
    if (problem || busy) return;
    if (attemptRef.current?.cart !== cart) attemptRef.current = { cart, key: newSaleKey() };
    const { key } = attemptRef.current;
    const { lines, payment } = cart;
    const soldAt = new Date().toISOString();
    const payload = buildSalePayload({ branchId, lines, totals, payment, note: cart.note });
    const cash = cashChange(totals.total, payment.given);
    const credit = creditSplit(totals.total, payment.paidNow);
    const customer = customers.find((c) => c.id === payment.customerId) ?? null;
    const receipt = receiptFromCart({ key, lines, totals, payment, cash, credit, customer, branchName, soldAt });

    setBusy(true);
    let sale = null;
    try {
      if (isOnline()) {
        try {
          const res = await createSale(payload, key, { timeout: ONLINE_TIMEOUT_MS });
          markReachable(true);
          sale = res?.data?.data ?? null;
        } catch (err) {
          const unreachable = isNoResponse(err) || GATEWAY.includes(err?.response?.status);
          if (!unreachable) {
            toast.error(errorMessage(err, t('counter.errors.saleFailed')));
            refresh?.();
            return;
          }
          markReachable(false);
        }
      }
      if (!sale) {
        try {
          await enqueue({
            key,
            soldAt,
            branchId,
            branchName,
            userId: user?.id ? String(user.id) : null,
            organizationId: user?.organizationId ? String(user.organizationId) : null,
            payload,
            receipt,
          });
        } catch {
          toast.error(t('counter.errors.couldNotSave'));
          return;
        }
      }
      await applySale({
        items: payload.items,
        customerId: payload.customerId ?? null,
        owed: payment.type === 'credit' ? credit.owed : 0,
      });
      setDone({
        queued: !sale,
        receipt: sale ? { ...receipt, _id: sale._id, createdAt: sale.createdAt ?? soldAt } : receipt,
      });
      attemptRef.current = null;
      dispatch({ type: 'clear' });
    } finally {
      setBusy(false);
    }
  };

  return { busy, done, problem, takePayment, closeDone: () => setDone(null) };
}
