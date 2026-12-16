import { date, maxLen, minLen, money, required } from '../../forms';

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

/** Record salary payment. */
export const salaryPaymentSchema = {
  employeeId: [required()],
  month: monthRule,
  amount: [required(), money({ min: 0.01, allowZero: false })],
  status: [required()],
  note: [maxLen(300)],
};

/** The request body, the same shape the page always sent. */
export const salaryPaymentBody = (values) => ({
  employeeId: values.employeeId,
  month: values.month,
  amount: Number(values.amount),
  status: values.status,
  note: String(values.note ?? '').trim() || null,
  // Paid from a non-drawer account (bank, JazzCash…); the drawer sends nothing
  ...(values.moneyAccountId ? { moneyAccountId: values.moneyAccountId } : {}),
});

/** The branch an employee works at (populated or plain id), '' when unknown. */
export const employeeBranchId = (employee) => {
  const b = employee?.branchId;
  return String((b && typeof b === 'object' ? b._id : b) ?? '');
};

const employeeFields = {
  name: [required(), minLen(2), maxLen(100)],
  phone: [maxLen(20)], // the server only checks the length
  designation: [maxLen(100)],
  // Optional on the server (empty means 0)
  monthlySalary: [money({ min: 0 })],
};

/** Add employee (the owner picks the branch) or edit (the branch can't change). */
export const employeeSchema = (mode) =>
  mode === 'create' ? { branchId: [required()], ...employeeFields } : employeeFields;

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
