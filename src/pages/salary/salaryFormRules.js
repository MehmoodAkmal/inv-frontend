import { date, maxLen, minLen, money, pkPhone, required, validateWith } from '../../forms';

/**
 * Rules for the payroll forms. Same limits as the server
 * (backend/src/validation/salary.js and employee.js), never stricter.
 */

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/** "YYYY-MM" with a real month (01–12), like the server's pattern. */
const monthRule = (value) => {
  const basic = required()(value) ?? date()(value);
  if (basic) return basic;
  return MONTH_RE.test(String(value).trim()) ? undefined : 'validation.date';
};

// A bonus needs a note (the server asks for it too)
const bonusNoteRule = (value, values) =>
  values?.isBonus && !String(value ?? '').trim() ? 'salaryForms.bonusNoteRequired' : undefined;

/**
 * Record salary payment. The status (Paid / Partial) is worked out by the
 * server from the agreed salary, so it is not asked here.
 */
export const salaryPaymentSchema = {
  employeeId: [required()],
  month: monthRule,
  amount: [required(), money({ min: 0.01, allowZero: false })],
  note: [bonusNoteRule, maxLen(300)],
};

const paisa = (n) => Math.round((Number(n) || 0) * 100);

/**
 * What this payment adds up to against the agreed salary, in whole paisa
 * so nothing drifts. paid = null when it is not known (another month).
 * { salary, paid, now, left, over } in rupees; over > 0 = more than the salary.
 */
export function salarySummary({ salary, paid, amount }) {
  const s = paisa(salary);
  const known = paid !== null && paid !== undefined;
  const p = known ? paisa(paid) : 0;
  const now = paisa(amount);
  return {
    salary: s / 100,
    paid: known ? p / 100 : null,
    now: now / 100,
    left: Math.max(0, s - p - now) / 100,
    over: s > 0 && known ? Math.max(0, p + now - s) / 100 : 0,
  };
}

/**
 * The form's checker: the schema, plus "more than the monthly salary" under
 * Amount (not for a bonus). `lookup(values)` gives { salary, paid } for the chosen
 * employee and month; fmt formats money for the message.
 */
export const salaryPaymentValidate = (lookup, fmt) => (values) => {
  const errors = validateWith(salaryPaymentSchema)(values);
  if (errors.amount || values.isBonus) return errors;
  const { salary, paid } = lookup(values) ?? {};
  const sum = salarySummary({ salary, paid, amount: values.amount });
  if (sum.over > 0) {
    errors.amount = { key: 'salaryForms.overpay', values: { over: fmt(sum.over), salary: fmt(sum.salary) } };
  }
  return errors;
};

/** Reverse one payment: a reason of 3 to 300 characters (the server's rule). */
export const salaryReverseSchema = { reason: [required(), minLen(3), maxLen(300)] };

/** Which payouts of a month can still be reversed (not old, not a reversal, not already reversed). */
export const canReversePayout = (p) => Boolean(p) && !p.legacy && p.kind !== 'reversal' && !p.reversedAt;

/** The request body, the same shape the page always sent. */
export const salaryPaymentBody = (values) => ({
  employeeId: values.employeeId,
  month: values.month,
  amount: Number(values.amount),
  note: String(values.note ?? '').trim() || null,
  ...(values.isBonus ? { isBonus: true } : {}),
  // Paid from a non-drawer account (bank, JazzCash…); the drawer sends nothing
  ...(values.moneyAccountId ? { moneyAccountId: values.moneyAccountId } : {}),
});

/** True when this is the person's own employee record (linked login). The owner may pay anyone. */
export function isOwnEmployee(employee, user) {
  if (!user || user.role === 'admin') return false;
  const linked = employee?.userId?._id ?? employee?.userId;
  const me = user.id ?? user._id;
  return Boolean(linked && me) && String(linked) === String(me);
}

/** The server's "that is your own salary" refusal (pay and reverse). */
export const isOwnSalaryRefusal = (err) => err?.response?.data?.code === 'SALARY_OWN_RECORD';

/** The branch an employee works at (populated or plain id), '' when unknown. */
export const employeeBranchId = (employee) => {
  const b = employee?.branchId;
  return String((b && typeof b === 'object' ? b._id : b) ?? '');
};

const employeeFields = (originalPhone) => ({
  name: [required(), minLen(2), maxLen(100)],
  phone: [maxLen(20), pkPhone(originalPhone)], // Pakistani mobile; an unchanged saved number is not checked
  designation: [maxLen(100)],
  // Optional on the server (empty means 0)
  monthlySalary: [money({ min: 0 })],
});

/** Add employee (the owner picks the branch) or edit (the branch can't change). */
export const employeeSchema = (mode, originalPhone) =>
  mode === 'create' ? { branchId: [required()], ...employeeFields() } : employeeFields(originalPhone ?? '');

/** The request body, the same shape the page always sent. */
export const employeeBody = (values, mode) => ({
  ...(mode === 'create' ? { branchId: values.branchId } : {}),
  name: String(values.name ?? '').trim(),
  phone: String(values.phone ?? '').trim() || null,
  designation: String(values.designation ?? '').trim() || null,
  monthlySalary: Number(values.monthlySalary),
  // Only the staff pages' edit form has the "is active" tick box
  ...(mode === 'edit' && typeof values.isActive === 'boolean' ? { isActive: values.isActive } : {}),
});
