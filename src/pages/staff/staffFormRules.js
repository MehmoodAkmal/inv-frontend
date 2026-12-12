import { email, maxLen, minLen, required } from '../../forms';

/**
 * Rules for the staff (login account) forms. Same limits as the server
 * (createStaffSchema / updateStaffSchema in backend/src/validation/auth.js),
 * never stricter. Names are sent trimmed, so they are checked trimmed.
 */

const nameRule = [required(), minLen(2), maxLen(50)];

/** The password is sent as typed (no trimming), so its raw length counts. */
const passwordRule = (value) => {
  const raw = String(value ?? '');
  if (raw === '') return 'validation.required';
  if (raw.length < 6) return { key: 'staffForms.passwordShort', values: { min: 6 } };
  if (raw.length > 128) return { key: 'staffForms.passwordLong', values: { max: 128 } };
  return undefined;
};

export const STAFF_ROLES = ['cashier', 'manager'];

/** Only manager or cashier can be made here (never admin). */
const roleRule = (value) => (STAFF_ROLES.includes(value) ? undefined : 'validation.required');

/** Add staff user (manager or cashier with a login). */
export const staffCreateSchema = {
  firstName: nameRule,
  lastName: nameRule,
  email: [required(), email()],
  password: passwordRule,
  role: roleRule,
  branchId: [required()],
};

/**
 * Edit staff user. The server lets branchId be left out, but the form always
 * sends it (it starts filled in), and an empty one would be refused.
 */
export const staffEditSchema = {
  firstName: nameRule,
  lastName: nameRule,
  branchId: [required()],
};

/** POST /staff body: the same shape the pages always sent. */
export const staffCreateBody = (values) => ({
  firstName: String(values.firstName ?? '').trim(),
  lastName: String(values.lastName ?? '').trim(),
  email: String(values.email ?? '').trim().toLowerCase(),
  password: values.password,
  role: values.role,
  branchId: values.branchId,
});

/** PUT /staff/:id body. */
export const staffEditBody = (values) => ({
  firstName: String(values.firstName ?? '').trim(),
  lastName: String(values.lastName ?? '').trim(),
  branchId: values.branchId,
  isActive: Boolean(values.isActive),
});

/** Branch id from a populated ({ _id, name }) or plain branchId. */
export const branchIdOf = (branchId) =>
  branchId && typeof branchId === 'object' ? branchId._id ?? '' : branchId ?? '';
