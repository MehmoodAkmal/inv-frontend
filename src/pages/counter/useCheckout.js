import { useContext, useRef, useState } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { createSale } from '../../services/saleService';
import { buildSalePayload, cashChange, creditSplit } from './cartMath';
import { lineName, withSoldAs } from './cartLines';
import { counterProblem } from './checkoutRules';
import { isNoResponse, isOnline, markReachable } from './offline/connectivity';
import { newSaleKey } from './offline/saleQueue';
import { personName, receiptFromCart, totalCreditOf } from './receipt';
import { formatCurrency, getCurrencySymbol } from '../../utils/currency';
import { refreshAfterSale } from '../../utils/salesChanged';

const ONLINE_TIMEOUT_MS = 12_000;
// The server could not be reached through the proxy: same as no answer.
const GATEWAY = [502, 503, 504];

/**
 * True when the organization's access has ended (now ≥ accessEndsAt from the
 * subscription summary): a sale made now would be refused, also when sent
 * later from the offline queue. Never for Unlimited (no accessEndsAt), and not
 * when the server already said the plan ended but nothing is blocked yet.
 */
export function counterAccessEnded(subscription, now = new Date()) {
  if (!subscription || subscription.type === 'unlimited' || subscription.status === 'unlimited') return false;
  if (!subscription.accessEndsAt) return false;
  const ends = new Date(subscription.accessEndsAt).getTime();
  if (Number.isNaN(ends) || now.getTime() < ends) return false;
  if (subscription.status === 'expired' && subscription.blocked === false) return false;
  return true;
}

/**
 * The sale body with the money account, only when the money went to a
 * non-drawer account and something was paid (the server ignores it at 0).
 * The offline queue stores this body as it is.
 */
export function withMoneyAccount(payload, payment) {
  const id = payment?.moneyAccountId;
  if (!id || !(Number(payload.amountPaid) > 0)) return payload;
  return { ...payload, moneyAccountId: String(id) };
}

/**
 * "Take payment". Online: POST /sales with this sale's Idempotency-Key.
 * Offline, or when the request gets no answer: the sale is queued (same key,
 * so a request that did reach the server is never recorded twice) and treated
 * as done. A refusal from the server (e.g. not enough stock) keeps the cart.
 *
 * checkoutError: why the last "Take payment" did not go through (the server
 * refused the sale, or the sale could not be saved on this device). Shown next
 * to the button. It belongs to the cart it was made for, so it goes away as
 * soon as the cart changes, and a new attempt clears it too.
 *
 * customerGone: the customer chosen for a credit sale is not in the catalog any
 * more (switched off, or the shop stopped sharing customers): choose again.
 *
 * subscription: the summary from useSubscription. Once access has ended
 * (counterAccessEnded) the sale is not taken at all, online or offline, and
 * onAccessEnded() asks the server again (it may have been renewed).
 */
export function useCheckout({
  user,
  branchId,
  branchName,
  cart,
  dispatch,
  totals,
  customers,
  applySale,
  enqueue,
  refresh,
  subscription,
  onAccessEnded,
  moneyAccounts,
  discountLimit = null,
  online = true,
  customerGone = false,
}) {
  const { t } = useTranslation();
  // Null without a provider (some tests): then there is no cache to refresh.
  const qc = useContext(QueryClientContext);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const attemptRef = useRef(null); // { cart, key }: the same cart retried keeps its key
  const [failure, setFailure] = useState(null); // { cart, message: { key } | { text } }
  const problem = counterProblem({
    lines: cart.lines,
    branchId,
    totals,
    payment: customerGone ? { ...cart.payment, customerId: null } : cart.payment,
    discount: cart.discount,
    limit: discountLimit,
    online,
  });

  const takePayment = async () => {
    if (problem || busy) return { ok: false };
    setFailure(null);
    if (counterAccessEnded(subscription)) {
      setFailure({ cart, message: { key: 'subscription.counterEnded' } });
      onAccessEnded?.();
      return { ok: false, failed: true };
    }
    if (attemptRef.current?.cart !== cart) attemptRef.current = { cart, key: newSaleKey() };
    const { key } = attemptRef.current;
    const { lines, payment } = cart;
    const soldAt = new Date().toISOString();
    const payload = withMoneyAccount(
      withSoldAs(buildSalePayload({ branchId, lines, totals, payment, note: cart.note }), lines),
      payment
    );
    const cash = cashChange(totals.total, payment.given);
    const credit = creditSplit(totals.total, payment.paidNow);
    const customer = customers.find((c) => c.id === payment.customerId) ?? null;
    const account = payload.moneyAccountId ? (moneyAccounts ?? []).find((a) => a._id === payload.moneyAccountId) : null;
    const receipt = receiptFromCart({
      key, lines, totals, payment, cash, credit, customer, branchId, branchName, soldAt,
      cashierName: personName(user),
      paidBy: payload.moneyAccountId ? (account?.name ?? '') : '',
    });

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
            setFailure({ cart, message: refusalMessage(err, { lines, user, t }) });
            refresh?.();
            return { ok: false, failed: true };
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
            // Only to tell the next person on this device whose sale it is; never sent
            userName: personName(user),
            organizationId: user?.organizationId ? String(user.organizationId) : null,
            payload,
            receipt,
          });
        } catch {
          setFailure({ cart, message: { key: 'counter.errors.couldNotSave' } });
          return { ok: false, failed: true };
        }
      }
      await applySale({
        items: payload.items,
        customerId: payload.customerId ?? null,
        owed: payment.type === 'credit' ? credit.owed : 0,
      });
      // Saved on the server: Home, stock and reports are out of date now.
      // A queued sale refreshes them when it is sent (SaleSyncProvider).
      if (sale) refreshAfterSale(qc);
      setDone({
        queued: !sale,
        // The sale went in after Close the day: it waits for the owner's review
        afterDayClose: Boolean(sale?.afterDayClose),
        receipt: sale
          ? {
              ...receipt,
              _id: sale._id,
              createdAt: sale.createdAt ?? soldAt,
              ...(payment.type === 'credit' ? totalCreditOf(sale) : {}),
            }
          : receipt,
      });
      attemptRef.current = null;
      dispatch({ type: 'clear' });
      return { ok: true };
    } finally {
      setBusy(false);
    }
  };

  // Any change to the cart (a new object from the reducer) hides the old error.
  const message = failure && failure.cart === cart ? failure.message : null;
  const checkoutError = message ? (message.key ? t(message.key, message.params) : message.text) : null;

  return { busy, done, problem, checkoutError, takePayment, closeDone: () => setDone(null) };
}

/** The product a refusal is about. */
const nameOf = (data, lines) => data.itemName ?? lines.find((l) => l.itemId === String(data.itemId))?.name ?? '';

/**
 * The server said no (stock ran out, discount too big…). Its own words are
 * the clearest, also when they are tagged to a field (errors.discount,
 * errors.amountPaid); without any, a general "could not complete" line.
 */
function refusalMessage(err, { lines, user, t }) {
  const data = err?.response?.data ?? {};
  // Over the person's discount limit, or below cost: told in plain words (en/ur), not the server's English.
  if (data.code === 'DISCOUNT_LIMIT') {
    const limit = Number(data.limit);
    return Number.isFinite(limit) ? { key: 'counter.errors.overLimit', params: { limit } } : { key: 'counter.errors.overLimitServer' };
  }
  // The product was changed since this line was made. The catalog is read again, and the cart follows it.
  if (data.code === 'AMOUNT_MISMATCH' || data.code === 'PACK_CHANGED') {
    const at = Object.keys(data.errors ?? {}).map((path) => /^items\.(\d+)\./.exec(path)?.[1]).find(Boolean);
    const params = { name: lines[at] ? lineName(lines[at], t) : '' };
    return { key: `counter.errors.${data.code === 'PACK_CHANGED' ? 'packChanged' : 'amountMismatch'}`, params };
  }
  if (data.code === 'CUSTOMERS_NOT_SHARED') return { key: 'counter.errors.notShared' };
  if (data.code === 'PRICE_REQUIRED') return { key: 'counter.errors.needPrice' };
  if (data.code === 'PRICE_TOO_LOW') {
    // Told to the owner only (belowCost): what the price or the discount may be
    if (data.belowCost) {
      const money = (amount) => formatCurrency(amount, getCurrencySymbol(user));
      if (data.itemId && Number(data.lowestPrice) > 0) {
        return { key: 'counter.errors.priceBelowCost', params: { name: nameOf(data, lines), price: money(data.lowestPrice) } };
      }
      if (!data.itemId && Number.isFinite(data.maxDiscount)) {
        return { key: 'counter.errors.discountBelowCost', params: { max: money(data.maxDiscount) } };
      }
    }
    // No product named: it is the discount. No lowest price told: it is the cost, which is never said.
    if (!data.itemId) return { key: 'counter.errors.discountTooLow' };
    const name = nameOf(data, lines);
    return Number(data.lowestPrice) > 0
      ? { key: 'counter.errors.priceBelowLowest', params: { name, price: formatCurrency(data.lowestPrice, getCurrencySymbol(user)) } }
      : { key: 'counter.errors.priceTooLow', params: { name } };
  }
  if (data.code === 'BELOW_COST') return { key: 'counter.errors.belowCost' };
  const fieldText = Object.values(data.errors && typeof data.errors === 'object' ? data.errors : {}).find(
    (m) => typeof m === 'string' && m.trim()
  );
  const text = typeof data.message === 'string' && data.message.trim() ? data.message : fieldText;
  if (text) return { text };
  return { key: 'counter.errors.saleFailed' };
}
