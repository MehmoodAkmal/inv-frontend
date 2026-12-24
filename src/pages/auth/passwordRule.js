/** A new password needs at least this many characters (same as the server). Signing in has no such rule. */
export const MIN_PASSWORD = 8;
const MAX_PASSWORD = 128;

/** Form rule for a new password. It is sent as typed (no trimming), so its raw length counts. */
export const newPasswordRule = (value) => {
  const raw = String(value ?? '');
  if (raw === '') return 'validation.required';
  if (raw.length < MIN_PASSWORD) return { key: 'staffForms.passwordShort', values: { min: MIN_PASSWORD } };
  if (raw.length > MAX_PASSWORD) return { key: 'staffForms.passwordLong', values: { max: MAX_PASSWORD } };
  return undefined;
};
