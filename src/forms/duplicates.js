import { useState } from 'react';

/**
 * A "this already exists" refusal (409 code DUPLICATE) as a small object, or null for any other error.
 *
 * Server contract (customers, suppliers; branches and money accounts send the same reasons):
 *   { code: 'DUPLICATE', message, errors: { name }, reason, existingId?, existingName?, existingInactive? }
 *   reason: 'same_name_phone' (no override), 'same_name' (resend with confirmDuplicate: true),
 *           'exists' | 'exists_inactive' (branches and money accounts: just choose another name).
 * `reason` is at the top level of the body.
 */
export function duplicateInfo(err) {
  const r = err?.response;
  const data = r?.data;
  if (!r || r.status !== 409 || data?.code !== 'DUPLICATE') return null;
  const field = data.errors && typeof data.errors === 'object' ? Object.keys(data.errors)[0] : null;
  return {
    reason: data.reason ?? null,
    field: field ?? 'name',
    existingId: data.existingId ?? null,
    existingName: data.existingName ?? null,
    existingInactive: data.existingInactive === true,
    // "Save anyway" is only offered when the server allows the override
    canOverride: data.reason === 'same_name',
    text: typeof data.message === 'string' ? data.message : null,
  };
}

/**
 * Keeps the refusal while the typed name and phone stay the same; changing
 * either clears it (nothing to reset by hand). `key` is the typed values joined,
 * e.g. `${values.name}|${values.phone}`.
 *   const dupBox = useDuplicate();
 *   dupBox.show(info, key)   // after a 409
 *   dupBox.forKey(key)       // the refusal to show now, or null
 */
export function useDuplicate() {
  const [state, setState] = useState(null);
  return {
    show: (info, key) => setState(info ? { info, key } : null),
    forKey: (key) => (state && state.key === key ? state.info : null),
  };
}

/** The typed values a refusal belongs to. */
export const duplicateKey = (values) => `${values?.name ?? ''}|${values?.phone ?? ''}`;
