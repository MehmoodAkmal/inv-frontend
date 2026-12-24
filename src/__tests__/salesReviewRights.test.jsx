import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import SalesReviewPage from '../pages/sales/review/SalesReviewPage';
import { reasonLines, reviewBlockedBy, reviewChoices, reviewQueueSummary } from '../pages/sales/review/reviewUtils';
import { getSalesForReview, reviewSale } from '../services/saleService';

// SEC-S8: nobody clears their own sale, some reasons are for the owner only,
// and the new reasons (sent late, another branch) are explained.

let mockUser;
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, permissions: { sales: { review: true } }, permissionsLoading: false }),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../services/saleService', () => ({ getSalesForReview: vi.fn(), reviewSale: vi.fn() }));

const OWNER = { id: 'o1', role: 'admin' };
const MANAGER = { id: 'm1', role: 'manager', branchId: 'b1' };
const sale = (reasons, seller = 'c1') => ({
  _id: 's1',
  branchId: { _id: 'b1', name: 'Lahore' },
  createdBy: { _id: seller, firstName: 'Bilal' },
  createdAt: '2026-12-05T08:30:00.000Z',
  totalAmount: 900,
  reviewStatus: 'pending',
  reviewReasons: reasons,
});

let client;
async function show(user, s) {
  mockUser = user;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  getSalesForReview.mockResolvedValue({ data: { data: [s] } });
  render(
    <QueryClientProvider client={client}>
      <BranchSelectionContext.Provider value={{ branches: [], selectedBranchId: 'all', setSelectedBranchId: () => {}, ownBranch: { id: 'b1' } }}>
        <MemoryRouter>
          <SalesReviewPage />
        </MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
  return screen.findByTestId('review-card');
}
const buttons = (card) => within(card).queryAllByRole('button').map((b) => b.textContent);

beforeEach(async () => {
  vi.clearAllMocks();
  await act(() => setLanguage('en'));
});

describe('New review reasons', () => {
  it('explains a late sale, another branch and a reason this app does not know', async () => {
    const card = await show(OWNER, sale(['late_sync', 'other_branch', 'sold_on_the_moon']));
    expect(card).toHaveTextContent('Sent more than 7 days after it was sold');
    expect(card).toHaveTextContent('Sold in a different branch from the one the seller works in now');
    expect(card).toHaveTextContent('Needs a check for another reason');
    expect(card).not.toHaveTextContent(/sold_on_the_moon|salesReview\./);
    expect(buttons(card)).toEqual(['Accept as is']);
  });

  it('does so in Urdu', async () => {
    await act(() => setLanguage('ur'));
    const card = await show(MANAGER, sale(['late_sync', 'other_branch']));
    expect(card).toHaveTextContent('بکنے کے 7 دن سے زیادہ بعد بھیجی گئی');
    expect(card).toHaveTextContent('اس برانچ میں بکی جو بیچنے والے کی موجودہ برانچ نہیں');
    expect(card).toHaveTextContent('اس سیل کا فیصلہ صرف مالک کر سکتا ہے۔');
  });

  it('counts them under the neutral wording on Owner Home', () => {
    expect(reasonLines(sale(['short_stock', 'new_one']))).toEqual(['unknown']);
    const list = [sale(['late_sync']), sale(['other_branch', 'day_closed']), sale(['new_one']), sale(['short_stock'])];
    expect(reviewQueueSummary(list, 4)).toMatchObject({ stock: 1, late: 1, other: 3 });
  });
});

describe('Who may decide', () => {
  it('names a branch that has closed since', async () => {
    const card = await show(MANAGER, sale(['branch_closed']));
    expect(card).toHaveTextContent('Sold in a branch that is closed now');
  });

  it.each(['discount_high', 'below_cost', 'other_branch', 'sold_before_count'])('%s: only the owner', async (reason) => {
    const card = await show(MANAGER, sale(['short_stock', reason]));
    expect(card).toHaveTextContent('Only the owner can decide this sale.');
    expect(buttons(card)).toEqual([]);
  });

  it('a manager cannot decide a sale they made', async () => {
    const card = await show(MANAGER, sale(['short_stock'], 'm1'));
    expect(card).toHaveTextContent('You made this sale, so someone else must check it.');
    expect(buttons(card)).toEqual([]);
  });

  it('a manager decides the rest, and the owner decides everything', () => {
    expect(reviewBlockedBy(sale(['short_stock', 'price_changed', 'day_closed', 'late_sync']), MANAGER)).toBeNull();
    expect(reviewBlockedBy(sale(['discount_high', 'other_branch'], 'o1'), OWNER)).toBeNull();
    // The seller as a plain id, and a deleted seller
    expect(reviewBlockedBy({ reviewReasons: [], createdBy: 'm1' }, MANAGER)).toBe('ownSale');
    expect(reviewBlockedBy({ reviewReasons: [], createdBy: null }, MANAGER)).toBeNull();
  });

  it("shows the server's words when it still refuses (403)", async () => {
    reviewSale.mockRejectedValue({ response: { status: 403, data: { message: 'Ask the owner to review this sale' } } });
    const card = await show(MANAGER, sale(['late_sync']));
    fireEvent.click(within(card).getByRole('button', { name: 'Accept as is' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByTestId('review-confirm'));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Ask the owner to review this sale');
  });
});

describe('Sold before a stock count, sent after it was approved', () => {
  const COUNTED = [
    { itemId: 'i1', itemName: 'Urea', quantity: 2, countedAt: '2026-12-05T10:00:00.000Z' },
    { itemId: 'i2', itemName: 'Seed', quantity: 1.5, countedAt: '2026-12-05T10:05:00.000Z' },
  ];
  const early = (extra = {}, more = []) => ({ ...sale(['sold_before_count', ...more]), countedItems: COUNTED, ...extra });
  const open = async (card, name) => {
    fireEvent.click(within(card).getByRole('button', { name }));
    return screen.findByRole('dialog');
  };
  const confirm = async (dialog, note) => {
    if (note) fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: note } });
    fireEvent.click(within(dialog).getByTestId('review-confirm'));
    await waitFor(() => expect(reviewSale).toHaveBeenCalled());
    return reviewSale.mock.lastCall;
  };
  beforeEach(() => {
    reviewSale.mockResolvedValue({ data: { data: {} } });
  });

  it('explains it and lists the products', async () => {
    const card = await show(OWNER, early());
    expect(card).toHaveTextContent('Sold before a stock count, but sent after the count was approved.');
    const lines = within(card).getAllByTestId('review-counted').map((l) => l.textContent);
    expect(lines[0]).toMatch(/^Urea: 2 taken from stock, but it was counted later, on .*15:00/);
    expect(lines[1]).toMatch(/^Seed: 1\.5 taken/);
    expect(buttons(card)).toEqual(['Put stock back', 'Leave stock as it is']);
  });

  it('puts the stock back, says how much, and refreshes stock', async () => {
    const card = await show(OWNER, early());
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const dialog = await open(card, 'Put stock back');
    expect(dialog).toHaveTextContent('Put stock back?');
    expect(within(dialog).getByTestId('review-put-back')).toHaveTextContent('Urea: 2 goes back to stockSeed: 1.5 goes back to stock');
    expect(await confirm(dialog, 'Checked')).toEqual(['s1', { resolution: 'stock_put_back', note: 'Checked' }]);
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['stock'] }));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['adjustments'] });
  });

  it('leaves the stock as it is', async () => {
    const dialog = await open(await show(OWNER, early()), 'Leave stock as it is');
    expect(dialog).toHaveTextContent('Leave stock as it is?');
    expect(dialog).toHaveTextContent('Nothing is added back to stock.');
    expect(within(dialog).queryByTestId('review-put-back')).toBeNull();
    expect(await confirm(dialog)).toEqual(['s1', { resolution: 'accepted', leaveStock: true }]);
  });

  it('sends leaveStock with "Stock corrected" when it was short too', async () => {
    const card = await show(OWNER, early({}, ['short_stock']));
    expect(buttons(card)).toEqual(['Put stock back', 'Stock corrected', 'Leave stock as it is']);
    const dialog = await open(card, 'Stock corrected');
    expect(dialog).toHaveTextContent('Nothing is added back to stock.');
    expect(await confirm(dialog)).toEqual(['s1', { resolution: 'stock_corrected', leaveStock: true }]);
  });

  it('never sends leaveStock for other sales (an older server refuses it)', async () => {
    const dialog = await open(await show(OWNER, sale(['short_stock'])), 'Accept as is');
    expect(await confirm(dialog)).toEqual(['s1', { resolution: 'accepted' }]);
  });

  it('keeps a refusal inside the dialog, and offers no put-back when nothing was taken', async () => {
    reviewSale.mockRejectedValue({ response: { status: 400, data: { message: 'The month is closed' } } });
    const dialog = await open(await show(OWNER, early()), 'Put stock back');
    await confirm(dialog);
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('The month is closed');
    expect(reviewChoices(early({ countedItems: [] }))).toEqual(['leave_stock']);
    expect(reviewChoices(early({ countedItems: undefined }))).toEqual(['leave_stock']);
  });

  it('shows a put-back in the reviewed list, also in Urdu', async () => {
    const done = early({ reviewStatus: 'stock_put_back', reviewedBy: { firstName: 'Akmal' }, reviewedAt: '2026-12-06T08:00:00.000Z' });
    const card = await show(OWNER, done);
    expect(within(card).getByText('Stock put back')).toBeInTheDocument();
    expect(buttons(card)).toEqual([]);
    await act(() => setLanguage('ur'));
    expect(within(card).getByText('اسٹاک واپس ڈالا')).toBeInTheDocument();
    expect(card).toHaveTextContent('اسٹاک گنتی سے پہلے بکی');
  });

  it('offers the owner both choices in Urdu', async () => {
    await act(() => setLanguage('ur'));
    expect(buttons(await show(OWNER, early()))).toEqual(['اسٹاک واپس ڈالیں', 'اسٹاک ویسا ہی رہنے دیں']);
  });
});
