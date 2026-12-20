import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import ChecksPage from '../pages/accounts/ChecksPage';
import { bridgeSum, scopeParams, sectionParams, summarize, emptySections, hintOf } from '../pages/accounts/checksRules';
import { getPeriod } from '../design-system/period';
import { getLedgerChecks } from '../services/ledgerService';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { role: 'admin', organizationName: 'Ali Traders' }, permissions: {} }) }));
vi.mock('../services/ledgerService', () => ({ getLedgerChecks: vi.fn() }));
const copyMock = vi.hoisted(() => ({ copyText: vi.fn() }));
vi.mock('../utils/copyText', () => copyMock);

const ok = (data) => Promise.resolve({ data: { success: true, data } });
const chk = (key, extra = {}) => ({
  key, label: `API ${key}`, severity: 'error', status: 'ok', ok: true, tolerance: { amount: 0, unit: 'rupees' },
  books: 0, documents: 0, difference: 0, rows: [], problems: [], hint: 'none', ...extra,
});
const BOOK_KEYS = ['balanced', 'hoAccount', 'partitions', 'sheet', 'branchSum', 'ar', 'ap', 'inventory', 'transit'];
const BOOKS_OK = { started: true, section: 'books', ranAt: '2026-12-21T10:00:00Z', durationMs: 1, status: 'ok', ok: true, window: null, checks: BOOK_KEYS.map((k) => chk(k)) };
const DRAWER_OK = { started: true, section: 'drawer', ranAt: '2026-12-21T10:00:02Z', durationMs: 1, status: 'ok', ok: true, window: null, checks: [chk('drawer', { severity: 'warn' })] };
const WINDOW = { from: '2026-12-01', to: '2026-12-21' };
const BRIDGE = [
  { code: 'salaryBasis', amount: -300 },
  { code: 'stockDifferences', amount: 150.5 },
  { code: 'cashShortOver', amount: -20.25 },
  { code: 'cogsRounding', amount: 0.01 },
  { code: 'frozenMonths', amount: 0 },
  { code: 'unexplained', amount: 0 },
];
const PLOLD = chk('plOld', { severity: 'info', books: 10000, documents: 10169.74, difference: -169.74, bridge: BRIDGE, reports: { source: 'closed', closedMonths: ['2026-11'] } });
const PERIOD_OK = {
  started: true, section: 'period', ranAt: '2026-12-21T10:00:03Z', durationMs: 1, status: 'ok', ok: true, window: WINDOW, startDate: '2026-01-01',
  checks: [
    chk('salesDocs', { counts: { saleEntries: 8, sales: 8, returnEntries: 1, returns: 1 }, rows: [{ branchId: 'b1', branchName: 'Cantt', books: 500, documents: 500, difference: 0 }] }),
    chk('plRecon', { rows: [
      { branchId: null, branchName: 'cogs', books: 10, documents: 10, difference: 0 },
      { branchId: null, branchName: 'expense:rent', books: 5, documents: 5, difference: 0 },
      { branchId: null, branchName: 'expense:salary', books: 7, documents: 7, difference: 0 },
    ] }),
    PLOLD,
  ],
};
const SRC = (extra = {}) => ({ books: null, documents: null, difference: null, rows: [], ...extra });
const SOURCES_OK = {
  started: true, section: 'sources', ranAt: '2026-12-21T10:00:04Z', durationMs: 1, status: 'ok', ok: true, window: WINDOW, startDate: '2026-01-01',
  checks: [
    chk('missingEntries', SRC({ missing: 0, items: [] })),
    chk('drift', SRC({ severity: 'warn', drift: 0, items: [] })),
    chk('orphanEntries', SRC({ orphans: 0, items: [], checked: 120 })),
    chk('ruleErrors', SRC({ severity: 'warn', ruleErrors: 0, items: [] })),
  ],
};
const SKIPPED = (section) => ({ started: true, section, status: 'skipped', reason: 'not_available_yet', checks: [], durationMs: 0 });

function respond(map) {
  getLedgerChecks.mockImplementation(({ section }) => ok(map[section] ?? SKIPPED(section)));
}
const ALL_OK = { books: BOOKS_OK, drawer: DRAWER_OK, period: PERIOD_OK, sources: SOURCES_OK };

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/accounts/checks']}>
        <Routes>
          <Route path="/accounts/checks" element={<ChecksPage />} />
          <Route path="/reports/profit-loss" element={<p>Reports page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}
const runAll = async () => {
  fireEvent.click(screen.getByTestId('run-checks'));
  return screen.findByTestId('checks-banner');
};

beforeEach(async () => {
  vi.clearAllMocks();
  copyMock.copyText.mockResolvedValue(true);
  await act(() => setLanguage('en'));
});

describe('Checks 3d: scope', () => {
  it('sends the scope to period and sources only, and runs nothing by itself', async () => {
    respond(ALL_OK);
    renderPage();
    const picker = screen.getByTestId('checks-scope');
    fireEvent.click(within(picker).getByRole('button', { name: 'Previous period' }));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(getLedgerChecks).not.toHaveBeenCalled();
    await runAll();
    const calls = Object.fromEntries(getLedgerChecks.mock.calls.map(([q]) => [q.section, q]));
    expect(calls.books).toEqual({ section: 'books' });
    expect(calls.drawer).toEqual({ section: 'drawer' });
    expect(calls.period).toMatchObject({ section: 'period', period: 'month' });
    expect(calls.period.date).toMatch(/^\d{4}-\d{2}-01$/);
    expect(calls.sources).toEqual(calls.period && { ...calls.period, section: 'sources' });
    expect(calls.period.startDate).toBeUndefined();
  });

  it('scope helpers: custom range and unscoped sections', () => {
    const custom = getPeriod('custom', new Date(2026, 11, 21), { start: new Date(2026, 10, 1), end: new Date(2026, 10, 15) });
    expect(scopeParams(custom)).toEqual({ period: 'custom', startDate: '2026-11-01', endDate: '2026-11-15' });
    expect(sectionParams('books', { period: 'month', date: '2026-12-01' })).toEqual({ section: 'books' });
    expect(sectionParams('sources', { period: 'month', date: '2026-12-01' })).toEqual({ section: 'sources', period: 'month', date: '2026-12-01' });
  });
});

describe('Checks 3d: clean run', () => {
  it('is green, shows the counts, the window, and translates the plRecon codes', async () => {
    respond(ALL_OK);
    renderPage();
    const banner = await runAll();
    expect(banner).toHaveAttribute('data-level', 'ok');
    expect(screen.getByTestId('section-period')).not.toHaveTextContent('Coming soon');
    expect(screen.getByText('Profit for the period', { selector: 'h2' })).toBeInTheDocument();
    expect(screen.getByText('Entries and records', { selector: 'h2' })).toBeInTheDocument();
    expect(screen.getByTestId('counts-salesDocs')).toHaveTextContent('8 of 8 sales are in the books; 1 of 1 returns.');
    expect(screen.getByTestId('window-period')).toHaveTextContent('1 Dec 2026');
    expect(screen.queryByTestId('clamped-period')).not.toBeInTheDocument();
    const card = screen.getByTestId('check-plRecon');
    fireEvent.click(within(card).getByText('Matches'));
    expect(within(card).getByText('Cost of goods sold')).toBeInTheDocument();
    expect(within(card).getByText('Rent')).toBeInTheDocument();
    expect(within(card).getByText('Salaries')).toBeInTheDocument();
    expect(card.textContent).not.toMatch(/expense:|expense_|\bcogs\b/);
    expect(screen.getByText('Cost of goods sold')).toBeInTheDocument();
    expect(screen.getByTestId('check-plOld')).toHaveTextContent('For your information');
  });
});

describe('Checks 3d: plOld bridge', () => {
  it('renders in order with signs, parts that sum to the difference, info, and the reports source', async () => {
    respond(ALL_OK);
    renderPage();
    await runAll();
    const t = screen.getByTestId('bridge-table');
    const rows = [...t.querySelectorAll('[data-testid^="bridge-"][data-order]')].map((r) => r.getAttribute('data-testid'));
    expect(rows).toEqual(['bridge-salaryBasis', 'bridge-stockDifferences', 'bridge-cashShortOver', 'bridge-cogsRounding', 'bridge-frozenMonths', 'bridge-unexplained']);
    expect(screen.getByTestId('bridge-salaryBasis')).toHaveTextContent('−');
    expect(screen.getByTestId('bridge-salaryBasis')).toHaveTextContent('The books count salary on the day you pay it. Reports count it in the month it is for.');
    expect(screen.getByTestId('bridge-salaryBasis').querySelector('td')).toHaveClass('text-danger');
    expect(screen.getByTestId('bridge-stockDifferences').querySelector('td')).toHaveClass('text-success');
    expect(screen.getByTestId('bridge-stockDifferences').querySelector('td')).toHaveTextContent('+');
    expect(screen.getByTestId('bridge-unexplained')).toHaveTextContent('Not explained');
    expect(screen.getByTestId('bridge-books')).toHaveTextContent('Books profit');
    expect(screen.getByTestId('bridge-reports')).toHaveTextContent('Reports profit');
    expect(screen.getByTestId('bridge-difference')).toHaveTextContent('Difference');
    // the parts add up to the difference
    expect(bridgeSum(PLOLD)).toBe(PLOLD.difference);
    expect(screen.getByTestId('bridge-sum').textContent).toBe(screen.getByTestId('bridge-difference').textContent.replace('Difference', 'The parts add up to'));
    expect(screen.getByTestId('reports-source')).toHaveTextContent('Reports use closed months');
    expect(screen.getByText('The old report cuts the day at 5 am Pakistan time.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Reports' })).toHaveAttribute('href', '/reports/profit-loss');
    expect(screen.getByTestId('checks-banner')).toHaveAttribute('data-level', 'ok');
  });

  it('a warn plOld (unexplained above Rs 1) is "Needs a look" with the support wording', async () => {
    const warn = { ...PLOLD, severity: 'warn', status: 'fail', ok: false, hint: 'support', difference: -52,
      bridge: BRIDGE.map((p) => (p.code === 'unexplained' ? { ...p, amount: 118.74 } : p)) };
    respond({ ...ALL_OK, period: { ...PERIOD_OK, status: 'warn', checks: [PERIOD_OK.checks[0], PERIOD_OK.checks[1], warn] } });
    renderPage();
    const banner = await runAll();
    expect(banner).toHaveAttribute('data-level', 'look');
    expect(screen.getByTestId('badge-plOld')).toHaveTextContent('Needs a look');
    expect(screen.getByTestId('hint-plOld')).toHaveTextContent("Tap 'Copy report for support'");
    expect(screen.getByTestId('bridge-unexplained')).toHaveTextContent('+');
  });

  it('an info check that is not ok never makes the banner red', () => {
    const s = emptySections();
    s.period = { status: 'done', data: { checks: [{ ...PLOLD, status: 'fail', ok: false }] } };
    expect(summarize(s).level).toBe('ok');
    expect(hintOf({ ...PLOLD, status: 'fail', hint: 'none' })).toBe('none');
  });
});

const ITEMS = Array.from({ length: 50 }, (_, i) => ({ type: 'sale', sourceId: `src${i}`, postingKey: `sale:secretkey${i}`, date: '2026-12-10', memo: `Memo ${i}` }));
const withSources = (checks) => ({ ...SOURCES_OK, status: 'error', ok: false, checks });

describe('Checks 3d: sources', () => {
  it('missingEntries: count wording, 50 items, "and N more", no postingKey on screen, but in the copied report', async () => {
    const missing = chk('missingEntries', SRC({ status: 'fail', ok: false, hint: 'repost', missing: 73, items: ITEMS }));
    respond({ ...ALL_OK, sources: withSources([missing, ...SOURCES_OK.checks.slice(1)]) });
    renderPage();
    const banner = await runAll();
    expect(banner).toHaveAttribute('data-level', 'fail');
    const card = screen.getByTestId('check-missingEntries');
    expect(within(card).getByTestId('summary-missingEntries')).toHaveTextContent('73 of your sales, payments or expenses did not reach the books.');
    expect(within(card).getByTestId('items-missingEntries').querySelectorAll('li')).toHaveLength(50);
    expect(within(card).getByTestId('more-missingEntries')).toHaveTextContent('and 23 more');
    expect(within(card).getByText('Memo 3')).toBeInTheDocument();
    expect(within(card).getByTestId('hint-missingEntries')).toHaveTextContent('We bring them in. Nothing is deleted.');
    expect(document.body.textContent).not.toMatch(/secretkey|src1\b/);
    fireEvent.click(screen.getByTestId('copy-report'));
    await waitFor(() => expect(copyMock.copyText).toHaveBeenCalled());
    const text = copyMock.copyText.mock.calls[0][0];
    expect(text).toContain('postingKey=sale:secretkey7');
    expect(text).toContain('sourceId=src7');
    expect(text).toContain('missing=73');
  });

  it('drift, orphanEntries (capped) and ruleErrors (no message)', async () => {
    const drift = chk('drift', SRC({ severity: 'warn', status: 'fail', ok: false, hint: 'support', drift: 2, items: [
      { type: 'expense', sourceId: 'e1', postingKey: 'k1', date: '2026-12-02', books: [{ a: 1 }], document: [{ a: 2 }] },
      { type: 'sale', sourceId: 's1', postingKey: 'k2', books: [], document: [] }] }));
    const orphan = chk('orphanEntries', SRC({ status: 'fail', ok: false, hint: 'support', orphans: 1, checked: 20000, capped: true, items: [{ type: 'sale', sourceId: 's9', postingKey: 'sale:gone', date: '2026-12-03', memo: 'Gone' }] }));
    const rule = chk('ruleErrors', SRC({ severity: 'warn', status: 'fail', ok: false, hint: 'support', ruleErrors: 3, items: [
      { type: 'sale', sourceId: 'x1', message: 'RAW rule exploded' }, { type: 'sale', sourceId: 'x2', message: 'RAW again' }, { type: 'expense', sourceId: 'x3', message: 'RAW third' }] }));
    respond({ ...ALL_OK, sources: withSources([SOURCES_OK.checks[0], drift, orphan, rule]) });
    renderPage();
    await runAll();
    expect(screen.getByTestId('summary-drift')).toHaveTextContent('2 entries no longer match their record');
    expect(screen.getByTestId('badge-drift')).toHaveTextContent('Needs a look');
    expect(screen.getByTestId('summary-orphanEntries')).toHaveTextContent('1 entry in the books has no matching record');
    expect(screen.getByTestId('orphans-checked')).toHaveTextContent('Checked 20000 entries.');
    expect(screen.getByTestId('orphans-checked')).toHaveTextContent('Only the newest 20,000 entries were checked.');
    expect(screen.getByTestId('summary-ruleErrors')).toHaveTextContent('3 records could not be added to the books');
    expect(document.body.textContent).not.toMatch(/RAW|sale:gone/);
    expect(within(screen.getByTestId('items-ruleErrors')).getByText('× 2')).toBeInTheDocument();
    expect(screen.getByTestId('hint-ruleErrors')).toHaveTextContent("Tap 'Copy report for support'");
    fireEvent.click(screen.getByTestId('copy-report'));
    await waitFor(() => expect(copyMock.copyText).toHaveBeenCalled());
    const text = copyMock.copyText.mock.calls[0][0];
    expect(text).toContain('message=RAW rule exploded');
    expect(text).toContain('capped=true');
    expect(text).toContain('orphans=1');
    expect(text).toContain('drift=2');
    expect(text).toContain('ruleErrors=3');
    expect(text).toContain('postingKey=sale:gone');
  });
});

describe('Checks 3d: windows, skipped, coming soon, too slow', () => {
  it('shows the clamped and narrowed notes', async () => {
    const w = { from: '2026-12-15', to: '2026-12-21', clamped: true, narrowed: true };
    respond({ ...ALL_OK, period: { ...PERIOD_OK, window: w, startDate: '2026-12-14' }, sources: { ...SOURCES_OK, window: { ...w, clamped: false } } });
    renderPage();
    await runAll();
    expect(screen.getByTestId('clamped-period')).toHaveTextContent('The books start on 14 Dec 2026. We compare from the next day.');
    expect(screen.getByTestId('narrowed-period')).toHaveTextContent('This period has a lot of data, so we checked only 15 Dec 2026 to 21 Dec 2026. Choose a shorter period to check more.');
    expect(screen.queryByTestId('clamped-sources')).not.toBeInTheDocument();
    expect(screen.getByTestId('narrowed-sources')).toBeInTheDocument();
  });

  it('a section skipped as too_early lists skipped checks with the start date and stays green', async () => {
    const skipped = (key, extra) => chk(key, { status: 'skipped', reason: 'too_early', books: null, documents: null, difference: null, ...extra });
    const period = { ...PERIOD_OK, status: 'skipped', reason: 'too_early', window: { from: '2026-12-21', to: '2026-12-21', clamped: true }, startDate: '2026-12-20',
      checks: [skipped('salesDocs'), skipped('plRecon'), skipped('plOld', { severity: 'info' })] };
    respond({ ...ALL_OK, period });
    renderPage();
    const banner = await runAll();
    expect(banner).toHaveAttribute('data-level', 'ok');
    expect(screen.getByTestId('skipped-salesDocs')).toHaveTextContent('Too early to check this period: the books start on 20 Dec 2026.');
    expect(screen.getByTestId('badge-plOld')).toHaveTextContent('Skipped');
    expect(screen.getByTestId('section-period')).toHaveAttribute('data-state', 'skipped');
    expect(screen.queryByTestId('bridge-table')).not.toBeInTheDocument();
  });

  it('keeps Coming soon for not_available_yet', async () => {
    respond({ books: BOOKS_OK, drawer: DRAWER_OK });
    renderPage();
    await runAll();
    expect(screen.getByTestId('section-period')).toHaveTextContent('Coming soon');
    expect(screen.getByTestId('section-sources')).toHaveTextContent('Coming soon');
  });

  it('a too_slow check in the new sections is "needs a look" with its own wording', async () => {
    const slow = chk('salesDocs', { status: 'too_slow', ok: false, hint: 'support', books: null, documents: null, difference: null });
    const slowSrc = chk('orphanEntries', SRC({ status: 'too_slow', ok: false, hint: 'support' }));
    respond({ ...ALL_OK, period: { ...PERIOD_OK, status: 'warn', checks: [slow, ...PERIOD_OK.checks.slice(1)] }, sources: withSources([SOURCES_OK.checks[0], SOURCES_OK.checks[1], slowSrc, SOURCES_OK.checks[3]]) });
    renderPage();
    const banner = await runAll();
    expect(banner).toHaveAttribute('data-level', 'look');
    expect(banner).toHaveTextContent('2 things need a look.');
    expect(screen.getByTestId('badge-salesDocs')).toHaveTextContent('Took too long');
    expect(screen.getByTestId('hint-orphanEntries')).toHaveTextContent('This took too long.');
  });

  it('the period hint has its own wording', () => {
    expect(hintOf({ status: 'fail', severity: 'error', hint: 'period' })).toBe('period');
    expect(hintOf({ status: 'fail', severity: 'error', hint: 'repost' })).toBe('repost');
  });

  it('salesDocs shows per-branch rows and the repost wording when entries are missing', async () => {
    const sd = chk('salesDocs', { status: 'fail', ok: false, hint: 'repost', books: 400, documents: 500, difference: -100,
      counts: { saleEntries: 7, sales: 8, returnEntries: 1, returns: 1 }, rows: [{ branchId: 'b1', branchName: 'Cantt', books: 400, documents: 500, difference: -100 }] });
    respond({ ...ALL_OK, period: { ...PERIOD_OK, status: 'error', checks: [sd, ...PERIOD_OK.checks.slice(1)] } });
    renderPage();
    await runAll();
    const card = screen.getByTestId('check-salesDocs');
    expect(within(card).getByText('Cantt')).toBeInTheDocument();
    expect(within(card).getByTestId('counts-salesDocs')).toHaveTextContent('7 of 8 sales');
    expect(within(card).getByTestId('hint-salesDocs')).toHaveTextContent('Nothing is deleted.');
  });
});

describe('Checks 3d: copy report and Urdu', () => {
  it('copies the window, scope, bridge and totals', async () => {
    respond(ALL_OK);
    renderPage();
    await runAll();
    fireEvent.click(screen.getByTestId('copy-report'));
    await waitFor(() => expect(copyMock.copyText).toHaveBeenCalled());
    const text = copyMock.copyText.mock.calls[0][0];
    expect(text).toMatch(/Scope: period=month date=\d{4}-\d{2}-\d{2}/);
    expect(text).toContain('window: 2026-12-01 to 2026-12-21');
    expect(text).toContain('books start 2026-01-01');
    expect(text).toContain('bridge salaryBasis=-300');
    expect(text).toContain('bridge unexplained=0');
    expect(text).toContain('counts={"saleEntries":8,"sales":8,"returnEntries":1,"returns":1}');
    expect(text).toContain('missing=0');
    expect(text).toContain('reports={"source":"closed"');
    expect(text).not.toMatch(/token|secret|password|authorization|bearer/i);
  });

  it('Urdu: plRecon codes and bridge texts are translated', async () => {
    await act(() => setLanguage('ur'));
    respond(ALL_OK);
    renderPage();
    await runAll();
    const card = screen.getByTestId('check-plRecon');
    fireEvent.click(card.querySelector('summary'));
    expect(within(card).getByText('کرایہ')).toBeInTheDocument();
    expect(within(card).getByText('تنخواہیں')).toBeInTheDocument();
    expect(card.textContent).not.toMatch(/expense:|cogs/);
    expect(screen.getByTestId('bridge-salaryBasis')).toHaveTextContent('تنخواہیں');
    expect(screen.getByTestId('bridge-unexplained')).toHaveTextContent('وجہ معلوم نہیں');
  });
});
