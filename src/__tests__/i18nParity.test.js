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

describe('English and Urdu translations', () => {
  it('have every validation message in both languages', () => {
    const needed = [
      'required', 'tooShort', 'tooLong', 'email', 'phone', 'number', 'money', 'min', 'max', 'date',
      'dateRange', 'network', 'unexpected', 'fixErrors', 'duplicate.email', 'duplicate.sku',
      'duplicate.barcode', 'duplicate.name',
    ];
    for (const key of needed) {
      expect(enKeys.get(`validation.${key}`), `en validation.${key}`).toBeTruthy();
      expect(urKeys.get(`validation.${key}`), `ur validation.${key}`).toBeTruthy();
    }
  });

  it('have exactly the same keys', () => {
    expect([...enKeys.keys()].filter((k) => !urKeys.has(k))).toEqual([]);
    expect([...urKeys.keys()].filter((k) => !enKeys.has(k))).toEqual([]);
  });

  it('use the same {{placeholders}} in validation messages', () => {
    for (const [key, value] of enKeys) {
      if (!key.startsWith('validation.')) continue;
      expect(placeholders(urKeys.get(key)), key).toEqual(placeholders(value));
    }
  });

  it('really translate the validation messages into Urdu', () => {
    for (const [key, value] of urKeys) {
      if (!key.startsWith('validation.')) continue;
      expect(/[؀-ۿ]/.test(value), key).toBe(true);
    }
  });

  it('have the day close money-out lines in both languages, with the same {{placeholders}}', () => {
    const keys = [
      'expensesPaid', 'expensesPaidDetail_one', 'expensesPaidDetail_other',
      'supplierPayments', 'supplierPaymentsDetail_one', 'supplierPaymentsDetail_other',
      'salaryPayments', 'salaryPaymentsDetail_one', 'salaryPaymentsDetail_other', 'negative',
    ].map((k) => `dayClose.expected.${k}`);
    for (const key of keys) {
      expect(enKeys.get(key), `en ${key}`).toBeTruthy();
      expect(urKeys.get(key), `ur ${key}`).toBeTruthy();
      expect(urKeys.get(key), `ur ${key} translated`).not.toEqual(enKeys.get(key));
      expect(placeholders(urKeys.get(key)), key).toEqual(placeholders(enKeys.get(key)));
    }
  });

  it('have the day close approval texts in both languages, translated, with the same {{placeholders}}', () => {
    const prefixes = ['dayClose.status.', 'dayClose.approval.', 'dayClose.late.', 'dayClose.attempts.', 'dayClose.sentBack.', 'home.attention.why.', 'home.till.drawer', 'home.till.profit', 'home.till.loss', 'home.balances.', 'home.loadFailed', 'home.attention.someFailed'];
    const extra = [
      'dayClose.unclosed.closeAgain', 'dayClose.unclosed.view', 'dayClose.unclosed.viewDay', 'dayClose.history.sentBack',
      'dayClose.toast.closedPending', 'home.attention.dayClosePending_one', 'home.attention.dayClosePending_other',
      'home.attention.dayClosePendingDetail', 'home.attention.check',
      'home.attention.salesReviewStock_one', 'home.attention.salesReviewStock_other', 'home.attention.salesReviewLate_one',
      'home.attention.salesReviewLate_other', 'home.attention.salesReviewLateDetail', 'home.attention.salesReviewAny_one',
      'home.attention.salesReviewAny_other', 'home.attention.salesReviewAnyDetail', 'salesReview.dayClosedLine', 'salesReview.dayClosedLineNoDay',
    ];
    const keys = [...[...enKeys.keys()].filter((k) => prefixes.some((p) => k.startsWith(p))), ...extra];
    expect(keys.length).toBeGreaterThan(30);
    for (const key of keys) {
      expect(enKeys.get(key), `en ${key}`).toBeTruthy();
      expect(urKeys.get(key), `ur ${key}`).toBeTruthy();
      expect(/[؀-ۿ]/.test(urKeys.get(key)), `ur ${key} translated`).toBe(true);
      expect(placeholders(urKeys.get(key)), key).toEqual(placeholders(enKeys.get(key)));
    }
  });

  it('have the closed-day lock and late change texts in both languages, translated, with the same {{placeholders}}', () => {
    const lock = ['closedStaff', 'closedOwner', 'overrideLabel', 'reasonLabel', 'reasonHint', 'reasonRequired', 'afterClose'].map(
      (k) => `dayLock.${k}`
    );
    const late = [
      'title_one', 'title_other', 'hint', 'byAt', 'reason', 'moved', 'more_one', 'more_other', 'marker_one', 'marker_other',
      'kinds.expense', 'kinds.customer_payment', 'kinds.supplier_payment', 'kinds.stock_in_payment', 'kinds.salary',
      'kinds.return', 'kinds.other', 'actions.create', 'actions.edit', 'actions.delete',
    ].map((k) => `dayClose.lateChanges.${k}`);
    for (const key of [...lock, ...late]) {
      expect(enKeys.get(key), `en ${key}`).toBeTruthy();
      expect(urKeys.get(key), `ur ${key}`).toBeTruthy();
      expect(/[؀-ۿ]/.test(urKeys.get(key)), `ur ${key} translated`).toBe(true);
      expect(placeholders(urKeys.get(key)), key).toEqual(placeholders(enKeys.get(key)));
    }
    expect(placeholders(urKeys.get('dayClose.lateChanges.item'))).toEqual(placeholders(enKeys.get('dayClose.lateChanges.item')));
  });
  it('have the money account texts in both languages, translated, with the same {{placeholders}}', () => {
    const prefixes = ['moneyAccounts.', 'accounts.', 'rowActions.moneyAccount.', 'dayClose.expected.notInDrawer'];
    const singles = ['nav.sections.accounts', 'nav.items.moneyAccounts', 'dayClose.late.notInDrawer'];
    const keys = [...[...enKeys.keys()].filter((k) => prefixes.some((p) => k.startsWith(p))), ...singles];
    expect(keys.length).toBeGreaterThan(60);
    for (const key of keys) {
      expect(enKeys.get(key), `en ${key}`).toBeTruthy();
      expect(urKeys.get(key), `ur ${key}`).toBeTruthy();
      expect(/[؀-ۿ]/.test(urKeys.get(key)), `ur ${key} is Urdu script`).toBe(true);
      expect(placeholders(urKeys.get(key)), key).toEqual(placeholders(enKeys.get(key)));
    }
    expect(urKeys.get('nav.sections.accounts')).toBe('حساب کتاب');
  });

  it('have an explicit, translated ⋮ menu label for every row action', () => {
    const keys = [...enKeys.keys()].filter((k) => k.startsWith('rowActions.'));
    // one key per thing and action, e.g. rowActions.category.edit (no bare "Edit"); 27 = 24 + customer.writeoff + writeoff.ledger + writeoff.reverse; 29 = 27 + customer.reactivate + supplier.reactivate; 30 = 29 + user.access; 31 = 30 + user.resetPassword; 33 = 31 + product.dailyOn + product.dailyOff; 34 = 33 + product.openOn; 35 = 34 + product.repack
    expect(keys.length).toBe(35);
    for (const key of keys) {
      expect(key.split('.'), key).toHaveLength(3);
      expect(urKeys.get(key), `ur ${key}`).toBeTruthy();
      expect(/[؀-ۿ]/.test(urKeys.get(key)), `ur ${key} is Urdu script`).toBe(true);
      expect(urKeys.get(key), `ur ${key} translated`).not.toEqual(enKeys.get(key));
    }
    for (const gone of ['branches.card.edit', 'branches.card.close']) {
      expect(enKeys.has(gone), gone).toBe(false);
      expect(urKeys.has(gone), gone).toBe(false);
    }
  });

  it('have the subscription texts in both languages, translated, with the same {{placeholders}}', () => {
    const prefixes = [
      'subscription.', 'clients.type.', 'clients.subscription.', 'clients.renew.', 'clients.renewals.',
    ];
    const singles = [
      'auth.login.suspended', 'auth.login.subscriptionExpired', 'auth.login.trialExpired',
      'clients.fields.subscriptionStart', 'clients.fields.graceDays', 'clients.fields.trialEndsOn',
      'clients.errors.paidUntilPast', 'clients.errors.paidUntilBeforeStart', 'clients.plan.unlimitedNotice',
      'clients.plan.confirmPast', 'clients.plan.confirmUnlimited', 'clients.renew.convertTrial',
      'subscription.support.none', 'subscription.counterEnded',
    ];
    const keys = [...enKeys.keys()].filter((k) => prefixes.some((p) => k.startsWith(p)));
    expect(keys.length).toBeGreaterThan(60);
    for (const key of [...new Set([...keys, ...singles])]) {
      expect(enKeys.get(key), `en ${key}`).toBeTruthy();
      expect(urKeys.get(key), `ur ${key}`).toBeTruthy();
      expect(/[؀-ۿ]/.test(urKeys.get(key)), `ur ${key} is Urdu script`).toBe(true);
      expect(placeholders(urKeys.get(key)), key).toEqual(placeholders(enKeys.get(key)));
    }
    // The old billing words are gone
    for (const gone of ['clients.billing.overdue', 'platform.home.cards.overdue', 'platform.clients.paymentLabel']) {
      expect(enKeys.has(gone), gone).toBe(false);
      expect(urKeys.has(gone), gone).toBe(false);
    }
  });
});
