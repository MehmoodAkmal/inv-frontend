import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import SalesReviewPage from '../pages/sales/review/SalesReviewPage';
import { reasonLines, reviewBlockedBy, reviewQueueSummary } from '../pages/sales/review/reviewUtils';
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

async function show(user, s) {
  mockUser = user;
  getSalesForReview.mockResolvedValue({ data: { data: [s] } });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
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

  it.each(['discount_high', 'below_cost', 'other_branch'])('%s: only the owner', async (reason) => {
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
