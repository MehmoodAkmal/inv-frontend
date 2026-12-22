import { describe, it, expect } from 'vitest';
import en from '../i18n/en.json';
import {
  MAX_LINES,
  TEMPLATES,
  accountOptions,
  allLineProblems,
  branchImbalance,
  buildBody,
  canSave,
  emptyLine,
  journalCsvFilename,
  journalCsvSpec,
  journalErrors,
  journalErrorInfo,
  journalServerErrors,
  openingCorrection,
  templateLines,
  templateOf,
  toPaisa,
  totals,
  usesOpeningEquity,
  warningKeys,
  withTemplateAmount,
  initialValues,
} from '../pages/accounts/journalRules';
import { sourceLink } from '../pages/accounts/ledgerRules';
import { groupLines } from '../pages/accounts/balanceSheetRules';
import { BRIDGE_CODES, bridgeParts, bridgeSum } from '../pages/accounts/checksRules';

const t = (key, opts) => {
  const parts = key.split('.');
  let v = en;
  for (const p of parts) v = v?.[p];
  return typeof v === 'string' ? v.replace(/{{(\w+)}}/g, (_, k) => opts?.[k] ?? '') : (opts?.defaultValue ?? key);
};
const acc = (over) => ({ accountId: 'x', code: '', name: 'X', nameUr: null, systemKey: null, type: 'asset', group: 'money', isMoney: false, moneyKind: null, branchId: null, branchName: null, branchFixed: false, headOnly: false, ...over });
const ACCOUNTS = [
  acc({ accountId: 'bank', name: 'Meezan Bank', isMoney: true, moneyKind: 'bank', branchFixed: true, branchId: null }),
  acc({ accountId: 'jazz', name: 'JazzCash', isMoney: true, moneyKind: 'jazzcash', branchFixed: true, branchId: 'b1', branchName: 'Main' }),
  acc({ accountId: 'cwo', name: 'Cash with owner', systemKey: 'cash_with_owner', isMoney: true, moneyKind: 'cash', branchFixed: true }),
  acc({ accountId: 'fa', code: '1400', name: 'Fixed assets', systemKey: 'fixed_assets', group: 'fixed_assets' }),
  acc({ accountId: 'ae', code: '2200', name: 'Accrued expenses', systemKey: 'accrued_expenses', type: 'liability', group: 'accruals' }),
  acc({ accountId: 'oi', code: '4400', name: 'Other income', systemKey: 'other_income', type: 'income' }),
  acc({ accountId: 'bc', code: '6300', name: 'Bank charges', systemKey: 'bank_charges', type: 'expense' }),
  acc({ accountId: 'adj', code: '6390', name: 'Other adjustments', systemKey: 'adjustments_expense', type: 'expense' }),
  acc({ accountId: 'cap', code: '3100', name: 'Owner capital', systemKey: 'owner_capital', type: 'equity', headOnly: true }),
  acc({ accountId: 'obe', code: '3300', name: 'Opening balance equity', systemKey: 'opening_balance_equity', type: 'equity', headOnly: true }),
];
const line = (accountId, debit, credit, extra) => emptyLine({ accountId, debit: debit ?? '', credit: credit ?? '', ...extra });

describe('paisa math', () => {
  it('reads amounts as whole paisa without float noise', () => {
    expect(toPaisa('0.1')).toBe(10);
    expect(toPaisa('1,250.55')).toBe(125055);
    expect(toPaisa('19.99')).toBe(1999);
    expect(toPaisa('1.005')).toBeNull();
    expect(toPaisa('abc')).toBeNull();
    expect(toPaisa('')).toBeNull();
  });

  it('0.1 + 0.2 against 0.3 is balanced', () => {
    const lines = [line('bc', '0.1'), line('adj', '0.2'), line('bank', '', '0.3')];
    expect(totals(lines)).toEqual({ debit: 30, credit: 30, difference: 0, balanced: true });
  });

  it('shows the difference and ignores blank rows', () => {
    const lines = [line('bc', '100'), line('bank', '', '99.99'), emptyLine()];
    expect(totals(lines)).toMatchObject({ debit: 10000, credit: 9999, difference: 1, balanced: false });
    expect(canSave(lines)).toBe(false);
  });

  it('nothing typed is never balanced; one row is not enough', () => {
    expect(totals([emptyLine(), emptyLine()]).balanced).toBe(false);
    expect(canSave([line('bc', '5')])).toBe(false);
    expect(canSave([line('bc', '5'), line('bank', '', '5')])).toBe(true);
  });
});

describe('per-branch imbalance', () => {
  it('lists only branches that are off; money accounts use their own branch, equity is Head office', () => {
    const lines = [line('bc', '100', '', { branchId: 'b2' }), line('bank', '', '100')];
    expect(branchImbalance(lines, ACCOUNTS)).toEqual([
      { branchId: 'b2', net: 10000 },
      { branchId: null, net: -10000 },
    ]);
    expect(branchImbalance([line('jazz', '50'), line('cap', '', '50')], ACCOUNTS)).toEqual([
      { branchId: 'b1', net: 5000 },
      { branchId: null, net: -5000 },
    ]);
    expect(branchImbalance([line('bc', '100'), line('bank', '', '100')], ACCOUNTS)).toEqual([]);
  });
});

describe('body', () => {
  it('sends only accepted keys, one side per line, a derived branch, and the row keys sent', () => {
    const lines = [line('bc', '1500.5', '', { branchId: 'b2' }), line('jazz', '', '1500.50'), emptyLine()];
    const { body, sentKeys } = buildBody({ day: '2026-12-20', reason: '  Fee  ', reference: ' ', lines }, ACCOUNTS);
    expect(body).toEqual({
      day: '2026-12-20',
      reason: 'Fee',
      lines: [
        { accountId: 'bc', branchId: 'b2', debit: 1500.5 },
        { accountId: 'jazz', branchId: 'b1', credit: 1500.5 },
      ],
    });
    expect(sentKeys).toEqual([lines[0].key, lines[1].key]);
    expect(buildBody({ day: 'd', reason: 'r', reference: ' S-9 ', lines }, ACCOUNTS).body.reference).toBe('S-9');
  });
});

describe('client checks', () => {
  it('day, reason and reference', () => {
    const ctx = { startDate: '2026-12-01', today: '2026-12-22' };
    expect(journalErrors({ day: '2026-12-22', reason: 'abc', reference: '' }, ctx)).toEqual({});
    expect(journalErrors({ day: '', reason: 'abc' }, ctx).day).toBe('ledger.journal.errors.dayRequired');
    expect(journalErrors({ day: '2026-12-23', reason: 'abc' }, ctx).day).toBe('ledger.journal.errors.dayFuture');
    expect(journalErrors({ day: '2026-11-30', reason: 'abc' }, ctx).day).toBe('ledger.journal.errors.dayBeforeStart');
    expect(journalErrors({ day: '2026-12-01', reason: 'ab' }, ctx).reason).toBe('ledger.journal.errors.reasonRequired');
    expect(journalErrors({ day: '2026-12-01', reason: 'a'.repeat(201) }, ctx).reason.key).toBe('ledger.journal.errors.reasonLong');
    expect(journalErrors({ day: '2026-12-01', reason: 'abc', reference: 'r'.repeat(61) }, ctx).reference.key).toBe('ledger.journal.errors.referenceLong');
  });

  it('row problems: missing account, no amount, both sides, bad amount', () => {
    const rows = [line('', '5'), line('bc'), line('bc', '5', '5'), line('bc', '0'), line('bc', '1.234'), line('bc', '5')];
    const p = allLineProblems(rows, ACCOUNTS);
    expect(p[rows[0].key]).toEqual({ accountId: 'ledger.journal.errors.pickAccount' });
    expect(p[rows[1].key]).toEqual({ debit: 'ledger.journal.errors.amountRequired' });
    expect(p[rows[2].key]).toEqual({ credit: 'ledger.journal.errors.oneSide' });
    expect(p[rows[3].key]).toEqual({ debit: 'ledger.journal.errors.amountPositive' });
    expect(p[rows[4].key]).toEqual({ debit: 'ledger.journal.errors.amountFormat' });
    expect(p[rows[5].key]).toBeUndefined();
  });

  it('the limit is 20 lines', () => {
    expect(MAX_LINES).toBe(20);
  });
});

describe('templates', () => {
  it('there are six, and every i18n text exists in English', () => {
    expect(TEMPLATES.map((x) => x.id)).toEqual(['bankCharges', 'interestIncome', 'fixedAsset', 'accrueExpense', 'ownerCapital', 'correctOpening']);
    for (const tp of TEMPLATES) {
      expect(en.ledger.journal.templates[tp.id]).toBeTruthy();
      expect(en.ledger.journal.templateHints[tp.id]).toBeTruthy();
    }
  });

  it('every two-line template balances once an amount is typed, on the right accounts', () => {
    for (const tp of TEMPLATES.filter((x) => !x.opening)) {
      const lines = templateLines(tp, ACCOUNTS, '250.75');
      expect(lines).toHaveLength(2);
      expect(lines.every((l) => l.accountId)).toBe(true);
      expect(totals(lines)).toMatchObject({ debit: 25075, credit: 25075, balanced: true });
    }
    const bank = templateLines(templateOf('bankCharges'), ACCOUNTS, '10');
    expect(bank.map((l) => l.accountId)).toEqual(['bc', 'bank']);
    expect(bank[0].debit).toBe('10');
    expect(templateLines(templateOf('interestIncome'), ACCOUNTS, '10').map((l) => l.accountId)).toEqual(['bank', 'oi']);
    expect(templateLines(templateOf('fixedAsset'), ACCOUNTS, '10').map((l) => l.accountId)).toEqual(['fa', 'bank']);
    expect(templateLines(templateOf('accrueExpense'), ACCOUNTS, '10').map((l) => l.accountId)).toEqual(['adj', 'ae']);
    expect(templateLines(templateOf('ownerCapital'), ACCOUNTS, '10').map((l) => l.accountId)).toEqual(['bank', 'cap']);
  });

  it('with no bank, the money side falls back to cash with owner; a missing account stays blank', () => {
    const noBank = ACCOUNTS.filter((a) => a.accountId !== 'bank');
    expect(templateLines(templateOf('bankCharges'), noBank, '5')[1].accountId).toBe('cwo');
    expect(templateLines(templateOf('bankCharges'), [], '5')[0].accountId).toBe('');
  });

  it('a template amount change updates only rows still made by the template', () => {
    const lines = templateLines(templateOf('bankCharges'), ACCOUNTS, '');
    const edited = [{ ...lines[0], tpl: undefined, debit: '7' }, lines[1]];
    const next = withTemplateAmount(edited, '99');
    expect(next[0].debit).toBe('7');
    expect(next[1].credit).toBe('99');
  });
});

describe('correct an opening figure', () => {
  it('posts only the difference against opening balance equity', () => {
    // Bank (asset): typed 90,000 but should be 100,000: debit the bank 10,000, credit equity
    const up = openingCorrection({ accountId: 'bank', typed: '90000', correct: '100000' }, ACCOUNTS);
    expect(up.difference).toBe(1000000);
    expect(up.lines.map((l) => [l.accountId, l.debit, l.credit])).toEqual([
      ['bank', '10000.00', ''],
      ['obe', '', '10000.00'],
    ]);
    // typed too high: the other way
    const down = openingCorrection({ accountId: 'bank', typed: '100000', correct: '99999.50' }, ACCOUNTS);
    expect(down.lines.map((l) => [l.accountId, l.debit, l.credit])).toEqual([
      ['bank', '', '0.50'],
      ['obe', '0.50', ''],
    ]);
    expect(totals(down.lines).balanced).toBe(true);
  });

  it('no difference posts nothing; unreadable input returns null', () => {
    expect(openingCorrection({ accountId: 'bank', typed: '5', correct: '5.00' }, ACCOUNTS).difference).toBe(0);
    expect(canSave(openingCorrection({ accountId: 'bank', typed: '5', correct: '5' }, ACCOUNTS).lines)).toBe(false);
    expect(openingCorrection({ accountId: 'bank', typed: 'x', correct: '5' }, ACCOUNTS)).toBeNull();
    expect(openingCorrection({ accountId: '', typed: '5', correct: '6' }, ACCOUNTS)).toBeNull();
  });

  it('detects opening balance equity for the banner', () => {
    expect(usesOpeningEquity([line('obe', '5'), line('bank', '', '5')], ACCOUNTS)).toBe(true);
    expect(usesOpeningEquity([line('cap', '5'), line('bank', '', '5')], ACCOUNTS)).toBe(false);
  });
});

describe('account picker', () => {
  it('groups by type and shows short codes only; Urdu uses the Urdu name', () => {
    const opts = accountOptions([...ACCOUNTS, acc({ accountId: 'u', code: '6300', name: 'Bank charges', nameUr: 'بینک چارجز', type: 'expense' })], t, 'en');
    const bc = opts.find((o) => o.value === 'bc');
    expect(bc.label).toBe('6300 Bank charges');
    expect(bc.group).toBe('Expenses');
    expect(opts.find((o) => o.value === 'bank').label).toBe('Meezan Bank');
    expect(opts.find((o) => o.value === 'jazz').label).toBe('JazzCash · Main');
    expect(accountOptions([acc({ accountId: 'u', code: '6300', name: 'Bank charges', nameUr: 'بینک چارجز', type: 'expense' })], t, 'ur')[0].label).toBe('6300 بینک چارجز');
  });
});

describe('server errors', () => {
  const fail = (status, data) => ({ isAxiosError: true, response: { status, data: { success: false, ...data } } });
  const sentKeys = ['r0', 'r1', 'r2'];

  it('maps dotted keys to the row that was sent and the field inside it', () => {
    const r = journalServerErrors(fail(400, { code: 'VALIDATION_ERROR', message: 'bad', errors: { 'lines.1.credit': 'both sides', 'lines.2.accountId': 'Pick one', day: 'Bad day' } }), { sentKeys });
    expect(r.rowErrors).toEqual({ r1: { credit: { text: 'both sides' } }, r2: { accountId: { text: 'Pick one' } } });
    expect(r.fieldErrors.day).toEqual({ text: 'Bad day' });
    expect(r.formError).toBeNull();
  });

  it('BUSINESS_RULE reasons become our own words under the account', () => {
    for (const reason of ['CONTROLLED', 'INACTIVE', 'NOT_FOUND', 'HEAD_ONLY']) {
      const r = journalServerErrors(fail(400, { code: 'BUSINESS_RULE', message: 'x', errors: { 'lines.0.accountId': 'server text' }, details: { reason, index: 0 } }), { sentKeys });
      expect(r.rowErrors.r0.accountId.key).toBe(`ledger.journal.errors.${reason}`);
      expect(en.ledger.journal.errors[reason]).toBeTruthy();
    }
    const branch = journalServerErrors(fail(400, { code: 'BUSINESS_RULE', message: 'x', errors: { 'lines.0.branchId': 'Other branch' } }), { sentKeys });
    expect(branch.rowErrors.r0.branchId).toEqual({ text: 'Other branch' });
  });

  it('JOURNAL_UNBALANCED shows the difference in the form message', () => {
    const r = journalServerErrors(fail(400, { code: 'JOURNAL_UNBALANCED', message: 'x', errors: { lines: 'unbalanced' }, details: { debit: 100, credit: 90, difference: 10 } }), { sentKeys, fmt: (n) => `Rs ${n}` });
    expect(r.formError).toEqual({ key: 'ledger.journal.errors.JOURNAL_UNBALANCED', values: { difference: 'Rs 10' } });
  });

  it('a "lines" count error goes to the form message', () => {
    const r = journalServerErrors(fail(400, { code: 'VALIDATION_ERROR', message: 'bad', errors: { lines: 'Add at least 2 accounts' } }), { sentKeys });
    expect(r.formError).toEqual({ text: 'Add at least 2 accounts' });
  });

  it('banner codes, key reuse, and the network', () => {
    for (const code of ['LEDGER_NOT_STARTED', 'LEDGER_OPENING_PENDING', 'LEDGER_PAUSED', 'JOURNAL_REVERSED', 'LEDGER_ENTRY_MISSING', 'LEDGER_JOURNAL_FAILED']) {
      expect(journalServerErrors(fail(409, { code, message: 'x' })).formError.key).toBe(`ledger.journal.errors.${code}`);
      expect(en.ledger.journal.errors[code]).toBeTruthy();
    }
    expect(journalServerErrors(fail(409, { code: 'IDEMPOTENCY_KEY_REUSED', message: 'x' })).newKey).toBe(true);
    expect(journalErrorInfo(fail(400, { code: 'VALIDATION_ERROR' }))).toBeNull();
    const net = journalServerErrors({ isAxiosError: true, code: 'ERR_NETWORK', message: 'Network Error' });
    expect(net.formError.key).toBe('validation.network');
  });
});

describe('list and CSV', () => {
  const J = (over) => ({
    _id: 'j1', day: '2026-12-20', reason: 'Bank fee', reference: 'S-1', totalAmount: 150, status: 'active', createdBy: { name: 'Owner' }, reversalReason: null,
    lines: [
      { accountId: 'bc', name: 'Bank charges', systemKey: 'bank_charges', debit: 150, credit: 0 },
      { accountId: 'bank', name: 'Meezan Bank', systemKey: null, debit: 0, credit: 150 },
    ],
    warnings: [], ...over,
  });

  it('one row per entry with plain dates and a Status column', () => {
    const spec = journalCsvSpec([J({}), J({ _id: 'j2', status: 'reversed', reversalReason: 'typo' })], { t, lang: 'en' });
    const [section] = spec.sections;
    expect(section.columns.map((c) => c.label)).toEqual(['Date', 'Reason', 'Reference', 'Debit accounts', 'Credit accounts', 'Amount', 'Status', 'Reversal reason', 'Recorded by']);
    expect(section.rows[0]).toEqual(['2026-12-20', 'Bank fee', 'S-1', 'Bank charges', 'Meezan Bank', 150, 'Active', '', 'Owner']);
    expect(section.rows[1][6]).toBe('Reversed');
    expect(section.rows[1][7]).toBe('typo');
  });

  it('file name and warnings', () => {
    expect(journalCsvFilename({ from: '2026-12-01' }, '2026-12-22')).toBe('manual-entries_2026-12-01_2026-12-22.csv');
    expect(journalCsvFilename({}, '2026-12-22')).toBe('manual-entries_start_2026-12-22.csv');
    expect(warningKeys({ warnings: [{ code: 'PRIOR_FY' }, { code: 'MONTH_CLOSED' }, { code: 'PRIOR_FY' }, { code: 'X' }] })).toEqual(['ledger.journal.warnings.PRIOR_FY', 'ledger.journal.warnings.MONTH_CLOSED']);
  });

  it('prefill keeps the lines of an old entry', () => {
    const v = initialValues({ today: '2026-12-22', prefill: { lines: [{ accountId: 'bc', branchId: null, debit: 5, credit: 0 }], reason: 'r' } });
    expect(v.lines).toHaveLength(2);
    expect(v.lines[0]).toMatchObject({ accountId: 'bc', debit: '5', credit: '' });
    expect(v.reason).toBe('r');
  });
});

describe('other screens learn the new things', () => {
  it('balance sheet: fixed assets and accruals have their own headings', () => {
    const assets = groupLines([{ group: 'money', amount: 5 }, { group: 'fixed', amount: 100 }], 'assets');
    expect(assets.map((g) => g.key)).toEqual(['money', 'fixed']);
    const liabs = groupLines([{ group: 'payable', amount: 5 }, { group: 'other', amount: 7 }], 'liabilities');
    expect(liabs.map((g) => g.key)).toEqual(['supplierDues', 'accruals']);
    expect(en.ledger.bs.groups.fixed).toBe('Fixed assets');
    expect(en.ledger.bs.groups.accruals).toBe('Expenses and other money still to pay');
  });

  it('the Checks bridge has seven codes, in order, and still adds up', () => {
    expect(BRIDGE_CODES).toEqual(['salaryBasis', 'stockDifferences', 'cashShortOver', 'cogsRounding', 'frozenMonths', 'manualJournal', 'badDebts', 'unexplained']);
    const check = { difference: 100, bridge: [{ code: 'unexplained', amount: 0 }, { code: 'manualJournal', amount: 100 }] };
    expect(bridgeParts(check).map((p) => p.code)).toEqual(['manualJournal', 'unexplained']);
    expect(bridgeSum(check)).toBe(100);
    expect(en.ledger.checks.bridge.codes.manualJournal).toBeTruthy();
    expect(en.ledger.checks.bridge.why.manualJournal).toBeTruthy();
  });

  it('entries link to their screens', () => {
    expect(sourceLink('manual_journal')).toBe('/accounts/journal');
    expect(sourceLink('money_move')).toBe('/accounts/moves');
    expect(en.ledger.source.manual_journal).toBe('Manual entry');
    expect(en.ledger.types.manual_journal).toBe('Manual entry');
  });
});
