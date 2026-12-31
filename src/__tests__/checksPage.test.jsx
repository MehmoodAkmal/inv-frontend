import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import i18n from '../i18n';
import ChecksPage from '../pages/accounts/ChecksPage';
import { buildReport, emptySections, summarize, groupChecks, SECTIONS } from '../pages/accounts/checksRules';
import { getLedgerChecks } from '../services/ledgerService';
import { filterNav, NAV_SECTIONS } from '../navigation/navConfig';
import page from '../pages/accounts/ChecksPage.jsx?raw';
import rules from '../pages/accounts/checksRules.js?raw';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { role: 'admin', organizationName: 'Ali Traders' }, permissions: {} }) }));
vi.mock('../services/ledgerService', () => ({ getLedgerChecks: vi.fn() }));
const copyMock = vi.hoisted(() => ({ copyText: vi.fn() }));
vi.mock('../utils/copyText', () => copyMock);

const ok = (data) => Promise.resolve({ data: { success: true, data } });
const httpFail = (status) => Promise.reject(Object.assign(new Error('x'), { isAxiosError: true, response: { status, data: { message: 'Bad request' } } }));

const chk = (key, extra = {}) => ({
  key, label: key, severity: 'error', status: 'ok', ok: true, tolerance: { amount: 0, unit: 'rupees' },
  books: 0, documents: 0, difference: 0, rows: [], problems: [], hint: 'none', ...extra,
});
const KEYS = ['balanced', 'hoAccount', 'partitions', 'sheet', 'branchSum', 'ar', 'ap', 'inventory', 'transit'];
const BOOKS_OK = { started: true, section: 'books', ranAt: '2026-12-21T10:00:00Z', durationMs: 1500, status: 'ok', ok: true, window: null, checks: KEYS.map((k) => chk(k)) };
const DRAWER_OK = { started: true, section: 'drawer', ranAt: '2026-12-21T10:00:02Z', durationMs: 300, status: 'ok', ok: true, window: null, checks: [chk('drawer', { severity: 'warn' })] };
const SKIPPED = (section) => ({ started: true, section, status: 'skipped', reason: 'not_available_yet', checks: [], durationMs: 0 });

const SECRET_PROBLEM = 'ar: customer 64abc balance 5000 vs 4000';
const BOOKS_FAIL = {
  ...BOOKS_OK, status: 'error', ok: false,
  checks: KEYS.map((k) =>
    k === 'ar'
      ? chk('ar', { status: 'fail', ok: false, books: 5000, documents: 4000, difference: 1000, hint: 'support', problems: [SECRET_PROBLEM],
          rows: [{ branchId: null, branchName: null, books: 5000, documents: 4000, difference: 1000 }, { branchId: 'b1', branchName: 'Cantt', books: 0, documents: 0, difference: 0 }] })
      : k === 'branchSum'
        ? chk('branchSum', { status: 'fail', ok: false, hint: 'support', rows: [{ branchId: null, branchName: 'net assets', books: 10, documents: 12, difference: -2 }] })
        : chk(k)
  ),
};
const DRAWER_WARN = { ...DRAWER_OK, status: 'warn', checks: [chk('drawer', { severity: 'warn', status: 'fail', ok: false, hint: 'wait', books: 900, documents: 800, difference: 100, rows: [{ branchId: 'b1', branchName: 'Cantt', books: 900, documents: 800, difference: 100 }] })] };

function respond(map) {
  getLedgerChecks.mockImplementation(({ section }) => {
    const v = map[section];
    return typeof v === 'function' ? v() : ok(v ?? SKIPPED(section));
  });
}

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/accounts/checks']}>
        <Routes>
          <Route path="/accounts/checks" element={<ChecksPage />} />
          <Route path="/accounts/start" element={<p>Start page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(async () => {
  vi.clearAllMocks();
  copyMock.copyText.mockResolvedValue(true);
  await act(() => setLanguage('en'));
});

describe('Checks page: running', () => {
  it('fetches nothing on mount; the button runs the sections in order and disables itself', async () => {
    const gates = {};
    const order = [];
    getLedgerChecks.mockImplementation(({ section }) => {
      order.push(section);
      if (section === 'books') return new Promise((r) => { gates.books = () => r({ data: { data: BOOKS_OK } }); });
      return ok(section === 'drawer' ? DRAWER_OK : SKIPPED(section));
    });
    renderPage();
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(getLedgerChecks).not.toHaveBeenCalled();
    const btn = screen.getByRole('button', { name: 'Run checks' });
    fireEvent.click(btn);
    await waitFor(() => expect(screen.getByTestId('run-checks')).toBeDisabled());
    expect(screen.getByTestId('section-books')).toHaveAttribute('data-state', 'running');
    expect(getLedgerChecks).toHaveBeenCalledTimes(1);
    await act(async () => gates.books());
    await waitFor(() => expect(screen.getByTestId('checks-banner')).toBeInTheDocument());
    expect(order).toEqual(['books', 'drawer', 'period', 'sources']);
    expect(screen.getByTestId('run-checks')).not.toBeDisabled();
  });

  it('a clean run gives the green banner, groups and Coming soon', async () => {
    respond({ books: BOOKS_OK, drawer: DRAWER_OK });
    renderPage();
    fireEvent.click(screen.getByTestId('run-checks'));
    const banner = await screen.findByTestId('checks-banner');
    expect(banner).toHaveTextContent('All checks passed.');
    expect(banner).toHaveAttribute('data-level', 'ok');
    expect(screen.getByText('Your books balance')).toBeInTheDocument();
    expect(screen.getByText('Books vs your records')).toBeInTheDocument();
    expect(screen.getAllByText('Cash drawer').length).toBeGreaterThan(0);
    expect(screen.getByTestId('section-period')).toHaveTextContent('Coming soon');
    expect(screen.getByTestId('section-sources')).toHaveTextContent('Coming soon');
    expect(screen.getByTestId('checked-at')).toHaveTextContent(/Checked at/);
    expect(screen.getByText(/does not stop anything/)).toBeInTheDocument();
  });

  it('a failing check shows rows (Head office, branchSum label), the support wording and no raw problems', async () => {
    respond({ books: BOOKS_FAIL, drawer: DRAWER_OK });
    renderPage();
    fireEvent.click(screen.getByTestId('run-checks'));
    const banner = await screen.findByTestId('checks-banner');
    expect(banner).toHaveTextContent('The books and your records disagree.');
    const card = screen.getByTestId('check-ar');
    expect(within(card).getByTestId('badge-ar')).toHaveTextContent('Failed');
    expect(within(card).getByText('Head office')).toBeInTheDocument();
    expect(within(card).getByText('Cantt')).toBeInTheDocument();
    expect(within(card).getByText('What we compared')).toBeInTheDocument();
    expect(within(card).getByTestId('hint-ar')).toHaveTextContent(/NOT affected\. Tap 'Copy report for support'/);
    expect(within(screen.getByTestId('check-branchSum')).getByText('Net assets')).toBeInTheDocument();
    expect(screen.queryByText(/customer 64abc/)).not.toBeInTheDocument();
  });

  it('the drawer warning uses the wait wording and counts as needs a look', async () => {
    respond({ books: BOOKS_OK, drawer: DRAWER_WARN });
    renderPage();
    fireEvent.click(screen.getByTestId('run-checks'));
    const banner = await screen.findByTestId('checks-banner');
    expect(banner).toHaveTextContent('1 thing needs a look.');
    expect(banner).toHaveAttribute('data-level', 'look');
    expect(screen.getByTestId('hint-drawer')).toHaveTextContent('It corrects itself at the next day close.');
    expect(screen.getByTestId('badge-drawer')).toHaveTextContent('Needs a look');
  });

  it('a too_slow check has its own wording and is not a failure of the books', async () => {
    const slow = { ...BOOKS_OK, status: 'warn', ok: false, checks: KEYS.map((k) => (k === 'sheet' ? chk('sheet', { status: 'too_slow', ok: false, hint: 'support', books: null, documents: null, difference: null }) : chk(k))) };
    respond({ books: slow, drawer: DRAWER_OK });
    renderPage();
    fireEvent.click(screen.getByTestId('run-checks'));
    const banner = await screen.findByTestId('checks-banner');
    expect(banner).toHaveAttribute('data-level', 'look');
    expect(banner).toHaveTextContent('1 thing needs a look.');
    expect(screen.getByTestId('badge-sheet')).toHaveTextContent('Took too long');
    expect(screen.getByTestId('hint-sheet')).toHaveTextContent('This took too long. Try again in a few minutes.');
    expect(screen.getByTestId('hint-sheet')).not.toHaveTextContent('NOT affected');
  });

  it('a 400 in one section shows inline and the others still run', async () => {
    respond({ books: () => httpFail(400), drawer: DRAWER_OK });
    renderPage();
    fireEvent.click(screen.getByTestId('run-checks'));
    expect(await screen.findByTestId('section-error-books')).toHaveTextContent('Bad request');
    await waitFor(() => expect(getLedgerChecks).toHaveBeenCalledTimes(4));
    expect(screen.getByTestId('section-drawer')).toHaveAttribute('data-state', 'ready');
    expect(await screen.findByTestId('checks-banner')).toHaveAttribute('data-level', 'look');
  });

  it('a network error on every section shows the framed error with a retry', async () => {
    getLedgerChecks.mockImplementation(() => Promise.reject(new Error('Network Error')));
    renderPage();
    fireEvent.click(screen.getByTestId('run-checks'));
    expect(await screen.findByText('Could not load the books. Please try again.')).toBeInTheDocument();
    expect(screen.queryByTestId('checks-banner')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
  });

  it('not started and opening pending', async () => {
    respond({ books: { started: false } });
    renderPage();
    fireEvent.click(screen.getByTestId('run-checks'));
    expect(await screen.findByText('Ledger has not started yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start ledger' })).toHaveAttribute('href', '/accounts/start');
    expect(getLedgerChecks).toHaveBeenCalledTimes(1);
  });

  it('opening pending', async () => {
    respond({ books: { started: false, openingPending: true } });
    renderPage();
    fireEvent.click(screen.getByTestId('run-checks'));
    expect(await screen.findByText('The ledger is still starting')).toBeInTheDocument();
  });
});

describe('Copy report for support', () => {
  it('copies the plain text with raw problems, the shop and no secrets, and shows Copied', async () => {
    respond({ books: BOOKS_FAIL, drawer: DRAWER_WARN });
    renderPage();
    fireEvent.click(screen.getByTestId('run-checks'));
    await screen.findByTestId('checks-banner');
    fireEvent.click(screen.getByTestId('copy-report'));
    await waitFor(() => expect(screen.getByTestId('copy-report')).toHaveTextContent('Copied'));
    const text = copyMock.copyText.mock.calls[0][0];
    expect(text).toContain('Shop: Ali Traders');
    expect(text).toContain('Section books: error, 1500 ms');
    expect(text).toContain('- ar: fail (error) books=5000 documents=4000 difference=1000');
    expect(text).toContain(`problem: ${SECRET_PROBLEM}`);
    expect(text).toContain('row Head office');
    expect(text).toContain('Section period: skipped (not_available_yet)');
    expect(text).not.toMatch(/token|secret|password|authorization|bearer/i);
  });
});

describe('Checks rules', () => {
  it('summarize and groupChecks', () => {
    const s = emptySections();
    expect(summarize(s).level).toBe('ok');
    s.books = { status: 'done', data: BOOKS_FAIL };
    expect(summarize(s)).toMatchObject({ level: 'fail', failed: 2 });
    expect(groupChecks(BOOKS_OK.checks).map((g) => g.key)).toEqual(['balance', 'records']);
    expect(SECTIONS).toEqual(['books', 'drawer', 'period', 'sources']);
  });
  it('buildReport leaves idle sections out', () => {
    expect(buildReport({ shop: '', now: new Date('2026-12-21T00:00:00Z'), sections: emptySections() })).toBe('Smart Counter POS - ledger checks report\nCreated: 2026-12-21T00:00:00.000Z');
  });
});

describe('Checks Urdu and guards', () => {
  it('Urdu texts', async () => {
    await act(() => setLanguage('ur'));
    respond({ books: BOOKS_FAIL, drawer: DRAWER_WARN });
    renderPage();
    fireEvent.click(screen.getByTestId('run-checks'));
    await screen.findByTestId('checks-banner');
    expect(screen.getByRole('heading', { name: 'جانچ پڑتال' })).toBeInTheDocument();
    expect(within(screen.getByTestId('check-ar')).getByText('ہیڈ آفس')).toBeInTheDocument();
    expect(within(screen.getByTestId('check-branchSum')).getByText('خالص اثاثے')).toBeInTheDocument();
    expect(i18n.t('nav.items.checks')).toBe('جانچ پڑتال');
  });

  it('the nav item is owner only, after Profit & loss (books)', () => {
    const items = NAV_SECTIONS.find((s) => s.id === 'accounts').items.map((i) => i.to);
    expect(items.indexOf('/accounts/checks')).toBe(items.indexOf('/accounts/profit-loss') + 1);
    const paths = (nav) => nav.flatMap((s) => s.items.map((i) => i.to));
    expect(paths(filterNav({ role: 'admin' }, null))).toContain('/accounts/checks');
    for (const role of ['manager', 'cashier']) {
      expect(paths(filterNav({ role }, { sales: { view: true } }))).not.toContain('/accounts/checks');
    }
  });

  const RAW_COLOUR = /\b(gray|slate|neutral|emerald|rose|amber|violet|blue|purple|red|green)-\d|bg-white|text-white|bg-black|bg-gradient|primary-(50|100|500|600|700)\b|brand-(50|100|200|300|400|500|700)\b|#[0-9a-fA-F]{3,6}\b/;
  const PHYSICAL = /\b(text-(left|right)|[mp][lr]-\d|(left|right)-\d)\b/;
  for (const [name, src] of [['ChecksPage.jsx', page], ['checksRules.js', rules]]) {
    it(`${name}: tokens only, logical alignment, no toast`, () => {
      expect(src.split('\n').filter((l) => RAW_COLOUR.test(l))).toEqual([]);
      expect(src).not.toMatch(PHYSICAL);
      expect(src).not.toMatch(/toast/);
    });
  }
});

describe('Checks page: journal size note', () => {
  const run = async (journal) => {
    respond({ books: journal === undefined ? BOOKS_OK : { ...BOOKS_OK, journal }, drawer: DRAWER_OK });
    renderPage();
    fireEvent.click(screen.getByTestId('run-checks'));
    await screen.findByTestId('checks-banner');
  };

  it('shows the size quietly, formatted, with no warning when ok', async () => {
    await run({ entries: 12345, slowThreshold: 80000, level: 'ok' });
    expect(screen.getByTestId('journal-size')).toHaveTextContent('Journal size: 12,345 entries');
    expect(screen.queryByTestId('journal-watch')).toBeNull();
  });

  it('shows nothing when journal is absent, unknown or entries is null', async () => {
    await run(undefined);
    expect(screen.queryByTestId('journal-note')).toBeNull();
  });

  it('shows nothing for unknown with null entries', async () => {
    await run({ entries: null, slowThreshold: 80000, level: 'unknown' });
    expect(screen.queryByTestId('journal-note')).toBeNull();
  });

  it('watch adds the calm note using warning tokens, no logical-direction breakage', async () => {
    await run({ entries: 70000, slowThreshold: 80000, level: 'watch' });
    const w = screen.getByTestId('journal-watch');
    expect(w).toHaveTextContent('The journal is getting large (over 64,000 entries). If reports feel slow, tell support so month-end snapshots can be switched on.');
    expect(w.className).toMatch(/text-warning/);
    expect(w.className).not.toMatch(/danger|\b(?:ml|mr|pl|pr|left|right)-/);
  });

  it('renders in Urdu', async () => {
    await act(() => setLanguage('ur'));
    await run({ entries: 70000, slowThreshold: 80000, level: 'watch' });
    expect(screen.getByTestId('journal-size')).toHaveTextContent('جرنل کا سائز');
    expect(screen.getByTestId('journal-watch')).toHaveTextContent('جرنل بڑا ہوتا جا رہا ہے');
  });
});
