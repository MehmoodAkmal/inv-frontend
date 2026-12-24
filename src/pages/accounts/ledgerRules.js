/** Pure helpers for the Trial balance and General ledger pages. */

/** Account types in the order a shop owner reads the books. */
export const ACCOUNT_TYPES = ['asset', 'liability', 'equity', 'income', 'expense'];

/** i18n key part of a system key ("expense:rent" -> "expense_rent"; ":" splits namespaces). */
export const accountKeyPart = (systemKey) => String(systemKey ?? '').replace(/[^a-zA-Z0-9_]/g, '_');

/**
 * The name to show. Urdu: the server's nameUr, else our own translation of the
 * preset account, else the stored name. English: the stored name.
 */
export function accountName(account, t, lang) {
  if (!account) return '';
  if (lang !== 'ur') return account.name ?? '';
  if (account.nameUr) return account.nameUr;
  if (account.systemKey) {
    const key = `ledger.accounts.${accountKeyPart(account.systemKey)}`;
    const own = t(key, { defaultValue: '' });
    if (own && own !== key) return own;
  }
  return account.name ?? '';
}

/** The code to show: only short preset codes (3 to 5 digits); money and own accounts have none. */
export const shownCode = (account) => (/^\d{3,5}$/.test(String(account?.code ?? '')) ? account.code : '');

/** Where the app can show the thing an entry came from (null = label only). */
const SOURCE_LINKS = {
  sale: '/sales',
  return: '/sales',
  customer_payment: '/payments',
  stock_in: '/stock',
  supplier_payment: '/suppliers',
  expense: '/expenses',
  salary: '/salary',
  day_close: '/day-close/history',
  transfer_send: '/stock/transfers',
  transfer_receive: '/stock/transfers',
  transfer_cancel: '/stock/transfers',
  adjustment: '/stock/adjustments',
  money_move: '/accounts/moves',
  manual_journal: '/accounts/journal',
  customer_writeoff: '/customers/write-offs',
  payment_reversal: '/payments',
  purchase_reversal: '/stock',
};
export const sourceLink = (sourceType) => SOURCE_LINKS[sourceType] ?? null;

/** Plain name of what an entry came from; "Other entry" for one this app does not know. */
export const sourceLabel = (t, sourceType) => t(`ledger.source.${sourceType}`, { defaultValue: t('ledger.source.other') });

/** Accounts of one type, grouped for the picker; types in book order, empty ones left out. */
export function groupByType(accounts) {
  const list = Array.isArray(accounts) ? accounts : [];
  return ACCOUNT_TYPES.map((type) => ({ type, accounts: list.filter((a) => a.type === type) })).filter(
    (g) => g.accounts.length > 0
  );
}

/** Options for the branch select: All / Head office / each branch. */
export function branchOptions(branches, t) {
  const real = (branches ?? []).filter((b) => b.isActive !== false);
  return [
    { value: 'all', label: t('ledger.branch.all') },
    { value: 'head', label: t('ledger.branch.head') },
    ...real.map((b) => ({ value: String(b._id), label: b.name })),
  ];
}

/** Name of the branch a line belongs to (null id = Head office). */
export function branchName(branchId, branches, t) {
  if (!branchId) return t('ledger.branch.head');
  return (branches ?? []).find((b) => String(b._id) === String(branchId))?.name ?? '';
}

/** Money to 2 decimals without float noise. */
export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** How far debits are from credits (0 when balanced). */
export const difference = (totals) => round2(Math.abs((totals?.debit ?? 0) - (totals?.credit ?? 0)));

/** A day shown in Karachi time. */
export function formatDay(iso, lang) {
  if (!iso) return '';
  return new Intl.DateTimeFormat(lang === 'ur' ? 'ur-PK' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Karachi',
  }).format(new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00+05:00` : iso));
}

const blankZero = (v) => (v ? v : '');

/** CSV spec of the trial balance. */
export function trialBalanceSpec(data, { t, lang }) {
  const rows = (data?.rows ?? []).map((r) => [
    shownCode(r.account),
    accountName(r.account, t, lang),
    blankZero(r.debit),
    blankZero(r.credit),
  ]);
  rows.push([t('ledger.tb.total'), '', data?.totals?.debit ?? 0, data?.totals?.credit ?? 0]);
  return {
    sections: [
      {
        columns: [
          { label: t('ledger.tb.code') },
          { label: t('ledger.tb.account') },
          { label: t('ledger.debit'), money: true },
          { label: t('ledger.credit'), money: true },
        ],
        rows,
      },
    ],
  };
}

/** CSV spec of one account's lines (opening and closing included). */
export function accountLedgerSpec(view, { t, lang }) {
  const rows = [
    ['', t('ledger.opening'), '', '', '', view.opening ?? 0],
    ...view.rows.map((r) => [
      formatDay(r.date, lang),
      r.memo || sourceLabel(t, r.sourceType),
      sourceLabel(t, r.sourceType),
      blankZero(r.debit),
      blankZero(r.credit),
      r.runningBalance,
    ]),
    ['', t('ledger.closing'), '', '', '', view.closing ?? 0],
  ];
  return {
    sections: [
      {
        columns: [
          { label: t('ledger.date') },
          { label: t('ledger.memo') },
          { label: t('ledger.sourceLabel') },
          { label: t('ledger.debit'), money: true },
          { label: t('ledger.credit'), money: true },
          { label: t('ledger.balance'), money: true },
        ],
        rows,
      },
    ],
  };
}
