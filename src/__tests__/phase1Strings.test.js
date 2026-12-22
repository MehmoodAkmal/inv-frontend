import { describe, it, expect } from 'vitest';
import en from '../i18n/en.json';
import ur from '../i18n/ur.json';

const flatten = (obj, prefix = '') =>
  Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === 'object' ? flatten(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v]]
  );
const enKeys = new Map(flatten(en));
const urKeys = new Map(flatten(ur));
const placeholders = (s) => (String(s).match(/{{\s*\w+\s*}}/g) ?? []).map((p) => p.replace(/\s/g, '')).sort();

// The texts added for the Phase 1 fixes (duplicates, branch close, salary, start ledger, quantities)
const PREFIXES = ['duplicates.', 'branches.closeCheck.', 'salaryForms.', 'accounts.start.review.'];
const SINGLES = [
  'validation.phoneFormat',
  'validation.qtyUnit',
  'counter.errors.badQuantity',
  'rowActions.customer.reactivate',
  'rowActions.supplier.reactivate',
  'suppliers.actions.reactivate',
  'branches.card.reopen',
  'branches.toast.reopened',
  'branches.toast.reopenFailed',
  'branches.form.nameTaken',
  'branches.form.nameTakenClosed',
  'branches.confirmClose.body',
];

describe('Phase 1 fix texts', () => {
  const keys = [...enKeys.keys()].filter((k) => PREFIXES.some((p) => k.startsWith(p)) || SINGLES.includes(k));

  it('has plenty of them, in both languages', () => {
    expect(keys.length).toBeGreaterThan(90);
    for (const key of SINGLES) expect(urKeys.has(key), key).toBe(true);
  });

  it('every one is real Urdu with the same {{placeholders}}', () => {
    for (const key of keys) {
      // a few salaryForms labels keep the English words the old forms always showed (translated in the Urdu step)
      const ur_ = urKeys.get(key);
      expect(ur_, `ur ${key}`).toBeTruthy();
      expect(/[؀-ۿ]/.test(ur_), `ur ${key} is Urdu script`).toBe(true);
      expect(placeholders(ur_), key).toEqual(placeholders(enKeys.get(key)));
    }
  });

  it('the old "cannot reopen" promise is gone from the close dialog', () => {
    expect(enKeys.get('branches.confirmClose.body')).not.toMatch(/can't reopen/i);
    expect(urKeys.get('branches.confirmClose.body')).not.toMatch(/نہیں کھولا جا سکتا/);
  });
});
