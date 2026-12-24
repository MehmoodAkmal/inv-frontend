import { round2 } from '../accounts/ledgerRules';
import { maxLen, minLen, money, pkPhone, required } from '../../forms';

/**
 * Rules for the customer and customer-payment forms. Same limits as the server
 * (backend/src/validation/customer.js and recordPaymentSchema in
 * controller/paymentController.js), never stricter.
 */

const nameRule = [required(), minLen(2), maxLen(100)];
// Pakistani mobile (03 + 9 digits). On edit, a number that was not changed is not checked.
const phoneRule = (original) => [maxLen(20), pkPhone(original)];
const addressRule = [maxLen(200)];

/** Add customer. The branch is only picked by the owner (staff use their own). */
export const customerCreateSchema = (isAdmin) => ({
  ...(isAdmin ? { branchId: [required()] } : {}),
  name: nameRule,
  phone: phoneRule(),
  address: addressRule,
  openingBalance: [money({ min: 0 })],
});

export const customerEditSchema = (originalPhone = '') => ({
  name: nameRule,
  phone: phoneRule(originalPhone ?? ''),
  address: addressRule,
});

export const noteRule = maxLen(500);

/**
 * Payment amount: required, more than 0, and (when the balance is known) not
 * more than the customer owes. The server refuses an overpayment too.
 * fmtCurr formats the balance shown in the message.
 */
export const paymentAmountRule = (balance, fmtCurr) => (value) => {
  const basic = required()(value) ?? money({ min: 0.01, allowZero: false })(value);
  if (basic) return basic;
  if (balance !== undefined && balance !== null && Number(value) > Number(balance)) {
    return { key: 'customerForms.overBalance', values: { balance: fmtCurr(Number(balance)) } };
  }
  return undefined;
};

/**
 * The server's overpayment refusal (400 BUSINESS_RULE, errors.amount): the
 * balance went down meanwhile (another payment or a return). Returns a message
 * for the amount field, or null for any other error.
 */
export function overpaymentMessage(err, fmtCurr) {
  const data = err?.response?.data;
  if (data?.code !== 'BUSINESS_RULE' || !data?.errors?.amount) return null;
  const text = String(data.errors.amount);
  const match = /balance:\s*(-?[\d.]+)/i.exec(text);
  // Another branch's customer: the server does not say the balance
  if (!match) return { key: 'customerForms.overpaidUnknown', text };
  return {
    key: 'customerForms.overpaidNow',
    values: { balance: fmtCurr(Number(match[1])) },
    text,
  };
}

/** The balance in a 409 CUSTOMER_HAS_BALANCE answer; null for any other error. */
export function balanceInTheWay(err) {
  const data = err?.response?.data;
  if (data?.code !== 'CUSTOMER_HAS_BALANCE') return null;
  const balance = round2(Number(data.data?.balance) || 0);
  return balance === 0 ? null : balance;
}

/**
 * An answer with success: false still means "no": turn it into an error so
 * useForm shows its message in the form, like any other refusal.
 */
export function assertOk(res) {
  if (res?.data && res.data.success === false) {
    throw Object.assign(new Error(res.data.message || 'Request failed'), {
      response: { status: 400, data: res.data },
    });
  }
  return res;
}
