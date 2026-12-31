import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { setLanguage } from '../i18n';
import TillCard from '../pages/home/TillCard';

/** Home "Today's till": the cash in the drawer is a counted number, or it says it is not known. */

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { role: 'admin' }, permissions: null }) }));

const till = { salesToday: 12000, cashInDrawerNow: 5500, otherAccounts: 0, owedFromToday: 0, cashSalesInDrawer: 12000 };
const show = (drawerNow, { over = {}, ...props } = {}) =>
  render(<TillCard loading={false} canCloseDay summary={{ today: { totalAmount: 12000, saleCount: 4, till: { ...till, ...over }, ...(drawerNow === undefined ? {} : { drawerNow }) } }} {...props} />);
const drawerText = () => screen.getByTestId('till-drawer').textContent;
const notes = () => screen.queryAllByTestId('till-drawer-note').map((n) => n.textContent);
const known = (over = {}) => ({ amount: 7500, branchesKnown: 1, branchesTotal: 1, openDays: 0, unknown: [], ...over });
const unknown = (...reasons) => ({
  amount: null, branchesKnown: 0, branchesTotal: reasons.length, openDays: 0,
  unknown: reasons.map((reason, i) => ({ branchId: `b${i}`, branchName: `Branch ${i}`, reason })),
});

beforeEach(() => act(() => setLanguage('en')));

describe('Cash in drawer now', () => {
  it('known: the counted number alone, never today\'s in and out', () => {
    show(known());
    expect(drawerText()).toBe('Rs. 7,500');
    expect(notes()).toEqual([]);
    expect(screen.queryByText('Cash in and out today')).not.toBeInTheDocument();
    expect(screen.queryByText(/5,500/)).not.toBeInTheDocument();
  });

  it('an empty drawer is a real number', () => {
    show(known({ amount: 0 }));
    expect(drawerText()).toBe('Rs. 0');
  });

  it.each([
    [1, 'Includes 1 day not closed'],
    [3, 'Includes 3 days not closed'],
  ])('%i days not closed', (openDays, text) => {
    show(known({ openDays }));
    expect(notes()).toEqual([text]);
  });

  it('some branches not known: which ones, at most two names', () => {
    const names = (...list) => list.map((branchName) => ({ branchName, reason: 'notCounted' }));
    const { unmount } = show(known({ branchesKnown: 2, branchesTotal: 3, unknown: names('Model Town') }));
    expect(notes()).toEqual(['In 2 of 3 branches. Not known: Model Town']);
    unmount();
    show(known({ branchesTotal: 5, openDays: 2, unknown: names('A', 'B', 'C', 'D') }));
    expect(notes()[0].replace(/[⁦⁩]/g, '')).toBe('In 1 of 5 branches. Not known: A, B +2');
    expect(notes()[1]).toBe('Includes 2 days not closed');
  });

  it.each([
    [['notCounted'], 'Count the drawer in Close the day to see it.'],
    [['sentBack'], 'The last day close was sent back. Count the drawer again.'],
    [['overdrawn', 'overdrawn'], 'More cash went out than the app knows came in. Count the drawer.'],
    [['sentBack', 'overdrawn'], 'Count the drawer in Close the day to see it.'],
    [['something_new'], 'Count the drawer in Close the day to see it.'],
    [[], 'Count the drawer in Close the day to see it.'],
  ])('not known, %j', (reasons, text) => {
    show(unknown(...reasons));
    expect(drawerText()).toBe('Not known');
    expect(notes()).toEqual([text]);
    // Today's cash in and out has its own name
    expect(screen.getByText('Cash in and out today')).toBeInTheDocument();
    expect(screen.getByTestId('till-cash-today')).toHaveTextContent('Rs. 5,500');
  });

  it('someone who may not close the day is not sent there', () => {
    show(unknown('notCounted'), { canCloseDay: false });
    expect(notes()).toEqual(['The drawer has not been counted.']);
  });

  it.each([undefined, null])('older server or a failed count (%s): only today\'s cash in and out', (drawerNow) => {
    show(drawerNow);
    expect(screen.queryByText('Cash in drawer now')).not.toBeInTheDocument();
    expect(screen.getByTestId('till-cash-today')).toHaveTextContent('Rs. 5,500');
  });

  it('reads in Urdu', async () => {
    await act(() => setLanguage('ur'));
    const { unmount } = show(unknown('notCounted'));
    expect(screen.getByText('اس وقت گلے میں نقد')).toBeInTheDocument();
    expect(drawerText()).toBe('معلوم نہیں');
    expect(notes()).toEqual(['دیکھنے کے لیے "دن بند کریں" میں گلہ گنیں۔']);
    expect(screen.getByText('آج نقد آیا اور گیا')).toBeInTheDocument();
    unmount();
    show(known({ openDays: 2, unknown: [{ branchName: 'الف' }, { branchName: 'ب' }], branchesTotal: 3 }));
    expect(notes()).toEqual(['3 میں سے 1 برانچوں میں۔ معلوم نہیں: الف، ب', 'اس میں 2 دن شامل ہیں جو بند نہیں ہوئے']);
    await act(() => setLanguage('en'));
  });
});

describe('On a phone the till stays short', () => {
  const phoneHidden = (el) => el.closest('.hidden') !== null;

  it('leaves out what is 0, the split bar and payments undone; the number of sales is beside "Sales today"', () => {
    show(known(), { over: { paymentsUndone: 500 } });
    expect(phoneHidden(screen.getByTestId('till-owed'))).toBe(true);
    expect(phoneHidden(screen.getByTestId('till-payments-undone'))).toBe(true);
    expect(phoneHidden(screen.getByRole('img', { hidden: true }))).toBe(true);
    expect(phoneHidden(screen.getByTestId('till-drawer'))).toBe(false);
    expect(screen.getByText(/4 sales/)).toHaveClass('sm:hidden');
  });

  it('keeps credit and other accounts when there is some', () => {
    show(known(), { over: { otherAccounts: 200, owedFromToday: 300 } });
    expect(phoneHidden(screen.getByTestId('till-owed'))).toBe(false);
    expect(phoneHidden(screen.getByTestId('till-other'))).toBe(false);
  });
});

describe("Profit on today's sales", () => {
  const card = (grossProfit, { yesterday, ...props } = {}) =>
    render(
      <TillCard
        loading={false}
        showProfit
        summary={{ today: { totalAmount: 12000, saleCount: 4, till, drawerNow: known(), ...(grossProfit === undefined ? {} : { grossProfit }) }, yesterday: { totalAmount: 1, ...(yesterday === undefined ? {} : { grossProfit: yesterday }) } }}
        {...props}
      />
    );
  const plain = (s) => s.replace(/[\u2066\u2069]/g, '');

  it('sits beside the drawer, says what it leaves out, and names yesterday without a percentage', () => {
    card(2400, { yesterday: 3100 });
    const tile = screen.getByTestId('till-profit').parentElement;
    expect(plain(tile.textContent)).toBe("Profit on today's salesRs. 2,400Before expenses and salariesYesterday, whole day: Rs. 3,100");
    expect(screen.getByTestId('till-drawer').parentElement.nextElementSibling).toBe(tile);
    // Its place: the number of sales is then beside "Sales today" on a computer too
    expect(screen.getByText(/4 sales/)).not.toHaveClass('sm:hidden');
    expect(screen.queryByText('Sales')).not.toBeInTheDocument();
    // Yesterday is for wider screens
    expect(screen.getByText(/Yesterday, whole day/)).toHaveClass('hidden', 'sm:block');
  });

  it('a loss is named a loss, without a minus; 0 is still a profit line', () => {
    const { unmount } = card(-350);
    expect(screen.getByText("Loss on today's sales")).toBeInTheDocument();
    expect(screen.getByTestId('till-profit').textContent).toBe('Rs. 350');
    unmount();
    card(0);
    expect(screen.getByText("Profit on today's sales")).toBeInTheDocument();
    expect(screen.getByTestId('till-profit').textContent).toBe('Rs. 0');
  });

  it.each([
    ['the server left it out (no right, or older)', undefined, {}],
    ['the right was taken away meanwhile', 2400, { showProfit: false }],
  ])('not shown: %s', (_name, value, props) => {
    card(value, props);
    expect(screen.queryByTestId('till-profit')).not.toBeInTheDocument();
    expect(screen.queryByText(/today's sales$/)).not.toBeInTheDocument();
  });

  it('reads in Urdu', async () => {
    await act(() => setLanguage('ur'));
    const { unmount } = card(2400, { yesterday: 3100 });
    expect(screen.getByText('آج کی سیل پر منافع')).toBeInTheDocument();
    expect(screen.getByText('اخراجات اور تنخواہوں سے پہلے')).toBeInTheDocument();
    expect(plain(screen.getByText(/کل پورے دن/).textContent)).toBe('کل پورے دن: Rs. 3,100');
    unmount();
    card(-1);
    expect(screen.getByText('آج کی سیل پر نقصان')).toBeInTheDocument();
    await act(() => setLanguage('en'));
  });
});
