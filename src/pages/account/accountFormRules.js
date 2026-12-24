import { email, maxLen, minLen, money, pkPhone, required } from '../../forms';
import { newPasswordRule } from '../auth/passwordRule';

/**
 * Rules for the Account Settings forms. Same limits as the server
 * (backend/src/validation/account.js), never stricter.
 */

const nameRule = [required(), minLen(2), maxLen(50)];

/** Personal profile. A saved phone that was not changed is not checked. */
export const profileSchemaFor = (originalPhone) => ({
  firstName: nameRule,
  lastName: nameRule,
  email: [required(), email()],
  phone: [maxLen(25), pkPhone(originalPhone)],
});
export const profileSchema = profileSchemaFor();

/** Staff see their name but can't change it, so it can't stop their other changes. */
export const staffProfileSchemaFor = (originalPhone) => {
  const { email: emailRule, phone } = profileSchemaFor(originalPhone);
  return { email: emailRule, phone };
};

/** PUT /account/profile body: the same shape the page always sent. */
export const profileBody = (values) => ({
  firstName: String(values.firstName ?? '').trim(),
  lastName: String(values.lastName ?? '').trim(),
  email: String(values.email ?? '').trim().toLowerCase(),
  phone: String(values.phone ?? '').trim() || undefined,
});

/** Cross-field rule: the confirmation must match the new password (error on confirm). */
export const passwordsMatch =
  (from = 'newPassword', to = 'confirmPassword', message = 'validation.passwordMismatch') =>
  (values) => {
    const a = String(values?.[from] ?? '');
    const b = String(values?.[to] ?? '');
    if (!b || a === b) return {};
    return { [to]: message };
  };

/** Change password. Use with the cross-field rule: validateWith(changePasswordSchema, passwordsMatch()). */
export const changePasswordSchema = {
  currentPassword: [required()],
  newPassword: newPasswordRule,
  confirmPassword: [required()],
};

/** Organization settings. The code and symbol are always sent, and the server refuses empty ones. */
export const organizationSchema = {
  name: [required(), minLen(2), maxLen(100)],
  currencyCode: [required(), maxLen(10)],
  currencySymbol: [required(), maxLen(10)],
};

/** PUT /account/organization body: the same shape the page always sent. */
export const organizationBody = (values) => ({
  name: String(values.name ?? '').trim(),
  currency: {
    code: String(values.currencyCode ?? '').toUpperCase().trim(),
    symbol: String(values.currencySymbol ?? '').trim(),
  },
});

/** Server keys for the organization body → form fields. */
export const organizationFieldMap = {
  'currency.code': 'currencyCode',
  'currency.symbol': 'currencySymbol',
};

/** PUT /account/organization body for "Branches share customers" (the server wants the business name too). */
export const shareCustomersBody = (values, orgName) => ({
  name: String(orgName ?? '').trim(),
  shareCustomers: values.shareCustomers === true,
});

/** Discount limits: percent of a sale, 0 to 100 (0 = no discount at all for that role). */
export const discountLimitsSchema = {
  discountLimitManager: [required(), money({ max: 100 })],
  discountLimitCashier: [required(), money({ max: 100 })],
};

/**
 * PUT /account/organization body for the discount limits. The server still
 * wants the business name with every save; the currency is left as it is.
 */
export const discountLimitsBody = (values, orgName) => ({
  name: String(orgName ?? '').trim(),
  discountLimitManager: Number(values.discountLimitManager),
  discountLimitCashier: Number(values.discountLimitCashier),
});
