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
