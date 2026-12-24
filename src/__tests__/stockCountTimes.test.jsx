import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import { SaleSyncContext } from '../pages/counter/offline/saleSyncContext';
import CountSheet from '../pages/stock/counts/CountSheet';
import CountReview from '../pages/stock/counts/CountReview';
import StartCountDialog from '../pages/stock/counts/StartCountDialog';
import { createCountClock } from '../pages/stock/counts/countClock';
import { changedLines, countSummary, editLine, isWholeNewNumber } from '../pages/stock/counts/countUtils';
import { approveStockCount, saveStockCountLines, submitStockCount } from '../services/stockCountService';
import { scan } from './scanHelper';

// Phase 3 (SEC-S5, PERF-N1): every counted line says how long ago it was
// counted, the sheet warns about unsent sales, and the review explains what
// moved after counting.

const USER = { id: 'u1', role: 'admin', organizationId: 'org1' };
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: USER, permissions: null, permissionsLoading: false }),
}));
let partSize; // undefined = the real size
vi.mock('../pages/stock/counts/countUtils', async (original) => {
  const real = await original();
  return { ...real, countParts: (changes) => real.countParts(changes, partSize) };
});
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../services/itemService', () => ({
  getItems: vi.fn(() =>
    Promise.resolve({ data: { data: [
      { _id: 'i1', name: 'Urea', barcode: '000111', unit: 'pcs' },
      { _id: 'i2', name: 'Seed', barcode: '000222', unit: 'pcs' },
    ] } })
  ),
}));
vi.mock('../services/categoryService', () => ({ getCategories: vi.fn(() => Promise.resolve({ data: { data: [] } })) }));
vi.mock('../services/stockCountService', () => ({
  saveStockCountLines: vi.fn(),
  submitStockCount: vi.fn(),
  approveStockCount: vi.fn(),
  rejectStockCount: vi.fn(),
  createStockCount: vi.fn(),
}));

const ok = (data) => Promise.resolve({ data: { success: true, data } });
const fail = (status, data) => Promise.reject(Object.assign(new Error('x'), { isAxiosError: true, response: { status, data } }));
const DRAFT = {
  _id: 'k1',
  status: 'draft',
  branchId: { _id: 'b1', name: 'Lahore' },
  lines: [
    { itemId: 'i1', itemName: 'Urea', unit: 'pcs', countedQuantity: null },
    { itemId: 'i2', itemName: 'Seed', unit: 'pcs', countedQuantity: 3 },
  ],
};

let perf;
let wall;
let visibility;
const pass = (seconds) => {
  perf += seconds * 1000;
  wall += seconds * 1000;
};
const setVisible = (v) => {
  visibility = v;
  document.dispatchEvent(new Event('visibilitychange'));
};

const show = (ui, { queue = [], others = [] } = {}) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider value={{ branches: [], selectedBranchId: 'all', setSelectedBranchId: () => {}, ownBranch: null }}>
        <SaleSyncContext.Provider value={{ queue, others }}>
          <MemoryRouter>{ui}</MemoryRouter>
        </SaleSyncContext.Provider>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
const type = (name, value) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const save = async () => {
  const before = saveStockCountLines.mock.calls.length;
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(saveStockCountLines.mock.calls.length).toBeGreaterThan(before));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Submit for approval' })).toBeEnabled());
  return saveStockCountLines.mock.lastCall[1];
};
/** Like a browser: `data` is what was typed or pasted (null when deleting). */
const input = (name, value, data, inputType = data === null ? 'deleteContentBackward' : 'insertText') => {
  const box = screen.getByLabelText(name);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, value);
  act(() => {
    box.dispatchEvent(new InputEvent('input', { bubbles: true, data, inputType }));
  });
};
const recount = (l) => ({ ...l, recount: true });
const line = (itemId, countedQuantity, first, last) => ({
  itemId,
  countedQuantity,
  ...(first === undefined ? {} : { secondsSinceFirstEdit: first, secondsSinceLastEdit: last }),
});

beforeEach(async () => {
  vi.resetAllMocks();
  const { getItems } = await import('../services/itemService');
  getItems.mockImplementation(() =>
    ok([
      { _id: 'i1', name: 'Urea', barcode: '000111', unit: 'pcs' },
      { _id: 'i2', name: 'Seed', barcode: '000222', unit: 'pcs' },
    ])
  );
  const { getCategories } = await import('../services/categoryService');
  getCategories.mockImplementation(() => ok([]));
  saveStockCountLines.mockImplementation(() => ok(DRAFT));
  submitStockCount.mockImplementation(() => ok({ ...DRAFT, status: 'submitted' }));
  perf = 50_000;
  wall = Date.parse('2026-12-24T08:00:00Z');
  visibility = 'visible';
  vi.spyOn(performance, 'now').mockImplementation(() => perf);
  vi.spyOn(Date, 'now').mockImplementation(() => wall);
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  await act(() => setLanguage('en'));
});
afterEach(() => vi.restoreAllMocks());

describe('The count clock', () => {
  it('ignores the device time being changed, either way', () => {
    const clock = createCountClock();
    const start = clock.now();
    wall += 3 * 3600_000;
    pass(10);
    wall -= 9 * 3600_000;
    pass(5);
    expect(clock.now() - start).toBe(15_000);
  });

  it('adds the time the phone slept with the page hidden, once', () => {
    const clock = createCountClock();
    const detach = clock.attach();
    const start = clock.now();
    pass(10);
    setVisible('hidden');
    wall += 20 * 60_000; // asleep: performance.now() stands still
    expect(clock.now() - start).toBe(10_000 + 20 * 60_000);
    setVisible('visible');
    pass(5);
    expect(clock.now() - start).toBe(15_000 + 20 * 60_000);
    // Another app open, or the time put back: nothing to add
    setVisible('hidden');
    pass(30);
    wall -= 3600_000;
    setVisible('visible');
    expect(clock.now() - start).toBe(45_000 + 20 * 60_000);
    detach();
  });
});

describe('When each line was counted', () => {
  it('sends the seconds since the first and last typing, worked out when sending', async () => {
    show(<CountSheet count={DRAFT} />);
    type('Urea', '1');
    pass(4);
    type('Urea', '12');
    pass(60.9);
    wall += 86_400_000; // the device date is corrected
    expect(await save()).toEqual([line('i1', 12, 64, 60)]);
  });

  it('keeps the times through a failed save, and a retry sends newer seconds', async () => {
    show(<CountSheet count={DRAFT} />);
    type('Urea', '5');
    pass(10);
    saveStockCountLines.mockImplementationOnce(() => fail(500, {}));
    expect(await save()).toEqual([line('i1', 5, 10, 10)]);
    pass(100);
    expect(await save()).toEqual([line('i1', 5, 110, 110)]);
    expect(saveStockCountLines).toHaveBeenCalledTimes(2);
  });

  it('forgets the times of a cleared line and starts afresh', async () => {
    show(<CountSheet count={DRAFT} />);
    type('Urea', '5');
    pass(30);
    type('Urea', '');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    pass(30);
    type('Urea', '6');
    pass(2);
    type('Seed', '');
    pass(3);
    expect(await save()).toEqual([recount(line('i1', 6, 5, 5)), line('i2', null)]);
  });

  it('a saved line counted again gets the new times, even when the number is the same', async () => {
    show(<CountSheet count={DRAFT} />);
    type('Seed', '4');
    pass(7);
    expect(await save()).toEqual([line('i2', 4, 7, 7)]);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled());
    pass(500);
    type('Seed', '');
    type('Seed', '3'); // what the server already has
    pass(9);
    expect(await save()).toEqual([recount(line('i2', 3, 9, 9))]);
  });

  it('keeps a number typed while the save was on its way', async () => {
    let answer;
    saveStockCountLines.mockImplementationOnce(() => new Promise((r) => { answer = r; }));
    show(<CountSheet count={DRAFT} />);
    type('Urea', '5');
    type('Seed', '9');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(answer).toBeTypeOf('function'));
    pass(3);
    type('Urea', '6');
    await act(async () => answer({ data: { data: DRAFT } }));
    expect(screen.getByLabelText('Urea')).toHaveValue('6');
    await waitFor(() => expect(screen.getByLabelText('Seed')).toHaveValue('3'));
    pass(1);
    expect(await save()).toEqual([line('i1', 6, 4, 1)]);
  });

  it('counts scans as edits, but not in the box the scan was typed into', async () => {
    show(<CountSheet count={DRAFT} />);
    const urea = screen.getByLabelText('Urea');
    await waitFor(() => {
      scan('424242', { target: document.body });
      expect(screen.getByTestId('scan-message')).toHaveTextContent('No product has this code');
    });
    type('Urea', '2');
    pass(20);
    scan('000222', { target: urea });
    pass(5);
    scan('000222', { target: urea });
    pass(1);
    expect(await save()).toEqual([line('i1', 2, 26, 26), line('i2', 5, 6, 1)]);
  });

  it('sends them with Submit too; a refused submit does not send saved numbers again', async () => {
    show(<CountSheet count={DRAFT} />);
    type('Urea', '5');
    pass(8);
    submitStockCount.mockImplementationOnce(() => fail(400, { message: 'Try later' }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit for approval' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Submit for approval' });
    fireEvent.click(confirm);
    expect(await within(dialog).findByText('Try later')).toBeInTheDocument();
    expect(saveStockCountLines).toHaveBeenLastCalledWith('k1', [line('i1', 5, 8, 8)]);
    pass(2);
    fireEvent.click(confirm);
    await waitFor(() => expect(submitStockCount).toHaveBeenCalledTimes(2));
    expect(saveStockCountLines).toHaveBeenCalledTimes(1); // saved the first time
  });

  it('clearing a saved line and entering it again is a recount, also through a failed save', async () => {
    show(<CountSheet count={DRAFT} />);
    input('Seed', '', null);
    input('Seed', '1', '1');
    pass(2);
    input('Seed', '12', '2');
    saveStockCountLines.mockImplementationOnce(() => fail(500, {}));
    expect(await save()).toEqual([recount(line('i2', 12, 2, 0))]);
    expect(await save()).toEqual([recount(line('i2', 12, 2, 0))]);
    // Saved now: the next small change is a normal edit again
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled());
    input('Seed', '34', '4');
    expect(await save()).toEqual([line('i2', 34, 0, 0)]);
  });

  it('a whole new number over a saved one is a recount, changing a digit is not', async () => {
    show(<CountSheet count={DRAFT} />);
    input('Seed', '35', '5');
    pass(10);
    expect((await save())[0]).toEqual(line('i2', 35, 10, 10));
    await waitFor(() => expect(screen.getByLabelText('Seed')).toHaveValue('3'));
    input('Seed', '30', '0');
    pass(10);
    input('Seed', '8', '8'); // selected and typed over
    pass(4);
    input('Seed', '87', '7');
    pass(1);
    expect(await save()).toEqual([recount(line('i2', 87, 5, 1))]);
  });

  it('scanning more onto a saved line is not a recount, unless it was cleared first', async () => {
    show(<CountSheet count={DRAFT} />);
    await waitFor(() => {
      scan('424242', { target: document.body });
      expect(screen.getByTestId('scan-message')).toHaveTextContent('No product has this code');
    });
    scan('000222', { target: document.body });
    expect(await save()).toEqual([line('i2', 4, 0, 0)]);
    await waitFor(() => expect(screen.getByLabelText('Seed')).toHaveValue('3'));
    input('Seed', '', null);
    scan('000222', { target: document.body });
    expect(await save()).toEqual([recount(line('i2', 1, 0, 0))]);
  });

  it('knows a whole new number from the way it was typed', () => {
    expect(isWholeNewNumber('10', '1', { data: '1', inputType: 'insertText' })).toBe(true);
    expect(isWholeNewNumber('10', '25', { data: '25', inputType: 'insertFromPaste' })).toBe(true);
    expect(isWholeNewNumber('10', '1', { data: null, inputType: 'deleteContentBackward' })).toBe(false);
    expect(isWholeNewNumber('10', '101', { data: '1', inputType: 'insertText' })).toBe(false);
    expect(isWholeNewNumber('10', '101', { data: '101', inputType: 'insertCompositionText' })).toBe(false);
    expect(isWholeNewNumber('', '5', { data: '5', inputType: 'insertText' })).toBe(false);
  });

  it.each(['secondsSinceFirstEdit', 'recount'])('an older server that refuses %s still gets the numbers', async (field) => {
    const message = `"[0].${field}" is not allowed`;
    saveStockCountLines.mockImplementationOnce(() => fail(400, { message, errors: { [`lines.0.${field}`]: message } }));
    show(<CountSheet count={DRAFT} />);
    input('Seed', '8', '8');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(saveStockCountLines).toHaveBeenCalledTimes(2));
    expect(saveStockCountLines.mock.calls[0][1]).toEqual([recount(line('i2', 8, 0, 0))]);
    expect(saveStockCountLines.mock.calls[1][1]).toEqual([line('i2', 8)]);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the first time while editing, and leaves untouched numbers out', () => {
    expect(editLine(editLine(undefined, '1', 5), '12', 9)).toEqual({ value: '12', firstAt: 5, lastAt: 9 });
    expect(editLine({ value: '1', firstAt: 5, lastAt: 5 }, '', 9)).toEqual({ value: '', recount: true });
    expect(changedLines(DRAFT.lines, { i2: { value: '3' } })).toEqual([]);
  });
});

describe('A large count goes in parts (2 products a part here, 500 for real)', () => {
  const ids = ['p1', 'p2', 'p3', 'p4', 'p5'];
  const BIG = {
    ...DRAFT,
    lines: ids.map((id) => ({ itemId: id, itemName: `Product ${id}`, unit: 'pcs', countedQuantity: null })),
  };
  const sizes = () => saveStockCountLines.mock.calls.map((c) => c[1].length);
  const countAll = () => ids.forEach((id) => type(`Product ${id}`, '1'));
  beforeEach(() => {
    partSize = 2;
  });
  afterEach(() => {
    partSize = undefined;
  });

  it('is 500 products a part', async () => {
    const { countParts } = await vi.importActual('../pages/stock/counts/countUtils');
    const changes = Array.from({ length: 1200 }, (_, i) => i);
    expect(countParts(changes).map((p) => p.length)).toEqual([500, 500, 200]);
    expect(countParts(changes).flat()).toEqual(changes);
    expect(countParts([])).toEqual([]);
  });

  it('each part has its own seconds, says how far it is, and a retry sends only the rest', async () => {
    show(<CountSheet count={BIG} />);
    countAll();
    pass(5);
    const answers = [];
    saveStockCountLines.mockImplementation(() => new Promise((resolve, reject) => answers.push({ resolve, reject })));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(answers).toHaveLength(1));
    expect(screen.getByTestId('count-progress')).toHaveTextContent('Saving: 0 of 5 products done.');
    // A number changed while the parts go out: kept, and no second save starts next to it
    pass(3);
    type('Product p1', '7');
    expect(screen.getByRole('button', { name: 'Submit for approval' })).toBeDisabled();
    expect(screen.getByTestId('count-progress')).toHaveTextContent('Saving: 0 of 5');
    await act(async () => answers[0].resolve({ data: { data: BIG } }));
    await waitFor(() => expect(answers).toHaveLength(2));
    expect(screen.getByTestId('count-progress')).toHaveTextContent('Saving: 2 of 5 products done.');
    expect(saveStockCountLines.mock.calls[0][1]).toEqual([line('p1', 1, 5, 5), line('p2', 1, 5, 5)]);
    expect(saveStockCountLines.mock.calls[1][1]).toEqual([line('p3', 1, 8, 8), line('p4', 1, 8, 8)]);
    const refused = { message: 'x', errors: { 'lines.1.countedQuantity': 'Whole numbers only' } };
    await act(async () => answers[1].reject(Object.assign(new Error('x'), { isAxiosError: true, response: { status: 400, data: refused } })));
    await waitFor(() => expect(screen.getByTestId('count-progress')).toHaveTextContent('2 of 5 products were saved.'));
    expect(screen.getByLabelText('Product p1')).toHaveValue('7');
    // The refused line is found in its own part
    expect(screen.getByLabelText('Product p4')).toHaveAttribute('aria-invalid', 'true');

    saveStockCountLines.mockClear();
    saveStockCountLines.mockImplementation(() => ok(BIG));
    pass(2);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(sizes()).toEqual([2, 2]));
    expect(saveStockCountLines.mock.calls.flatMap((c) => c[1])).toEqual([
      line('p1', 7, 10, 2),
      line('p3', 1, 10, 10),
      line('p4', 1, 10, 10),
      line('p5', 1, 10, 10),
    ]);
    await waitFor(() => expect(screen.queryByTestId('count-progress')).toBeNull());
  });

  it('Submit waits for every part, and is not sent when one fails', async () => {
    show(<CountSheet count={BIG} />);
    countAll();
    saveStockCountLines.mockImplementationOnce(() => ok(BIG)).mockImplementationOnce(() => fail(500, {}));
    fireEvent.click(screen.getByRole('button', { name: 'Submit for approval' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Submit for approval' });
    fireEvent.click(confirm);
    await waitFor(() => expect(within(dialog).getByTestId('count-progress')).toHaveTextContent('2 of 5 products were saved.'));
    expect(submitStockCount).not.toHaveBeenCalled();
    fireEvent.click(confirm);
    await waitFor(() => expect(submitStockCount).toHaveBeenCalledTimes(1));
    expect(sizes()).toEqual([2, 2, 2, 1]);
  });
});

describe('Unsent sales on this device', () => {
  const sale = (key, extra) => ({ key, branchId: 'b1', userId: 'u1', organizationId: 'org1', soldAt: '2026-12-24T07:00:00Z', status: 'waiting', ...extra });

  it('warns on the sheet and before Submit, but does not block', async () => {
    show(<CountSheet count={DRAFT} />, {
      queue: [sale('a'), sale('b', { status: 'attention' }), sale('c', { branchId: 'b2' })],
      others: [sale('d', { userId: 'u2', userName: 'Sana' }), sale('e', { userId: 'x', userName: 'Stranger', organizationId: 'org2' })],
    });
    const note = screen.getByTestId('count-unsent');
    expect(note).toHaveTextContent('Send the sales on this device before you submit');
    expect(note).toHaveTextContent('1 sale of yours is still waiting to send.');
    expect(note).toHaveTextContent('1 sale of yours was not accepted');
    expect(note).toHaveTextContent('Sana made 1 sale on this device that is not sent yet.');
    expect(note).not.toHaveTextContent('Stranger');
    fireEvent.click(screen.getByRole('button', { name: 'Submit for approval' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('count-unsent')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Submit for approval' }));
    await waitFor(() => expect(submitStockCount).toHaveBeenCalled());
  });

  it('says nothing for another branch or another shop', () => {
    show(<CountSheet count={DRAFT} />, {
      queue: [sale('c', { branchId: 'b2' })],
      others: [sale('e', { userId: 'x', organizationId: 'org2' })],
    });
    expect(screen.queryByTestId('count-unsent')).toBeNull();
  });

  it('gives the tip on the sheet and when starting, also in Urdu', async () => {
    show(<StartCountDialog open onOpenChange={() => {}} />);
    expect(screen.getByRole('dialog')).toHaveTextContent('count one category at a time');
    await act(() => setLanguage('ur'));
    show(<CountSheet count={DRAFT} />);
    expect(screen.getAllByText(/ایک وقت میں ایک کیٹیگری گنیں/).length).toBeGreaterThan(0);
  });
});

describe('Reviewing a count', () => {
  const COUNT = {
    _id: 'k1',
    status: 'submitted',
    lines: [
      { itemId: 'i1', itemName: 'Urea', expectedQuantity: 10, countedQuantity: 9, countAgain: true, movedAfterCount: -3 },
      { itemId: 'i2', itemName: 'Seed', expectedQuantity: 5, countedQuantity: 5, countAgain: true, movedAfterCount: 2 },
      { itemId: 'i3', itemName: 'Spray', expectedQuantity: 4, countedQuantity: 3, countAgain: false, movedAfterCount: 0 },
    ],
  };
  const notes = (id) => screen.queryByTestId(`count-notes-${id}`);

  it('marks lines to count again and explains what moved after counting', () => {
    show(<CountReview count={COUNT} canApprove showValue={false} />);
    expect(screen.getByTestId('count-again-note')).toHaveTextContent('2 products were sold or moved');
    expect(notes('i1')).toHaveTextContent('Sold while counting, count again');
    expect(notes('i1')).toHaveTextContent('System had 10 when it was counted. After that 3 went out, so 7 left.');
    expect(screen.getByText('Spray')).toBeInTheDocument();
    expect(notes('i3')).toBeNull();
    // A line to count again may have no difference: its own filter finds it
    expect(screen.queryByText('Seed')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Count again/ }));
    expect(notes('i2')).toHaveTextContent('After that 2 came in, making 7.');
    expect(screen.queryByText('Spray')).toBeNull();
    expect(screen.getByRole('button', { name: 'Approve and fix stock' })).toBeEnabled();
  });

  it('says what stock was set to on an approved count', () => {
    show(<CountReview count={{ ...COUNT, status: 'approved' }} showValue={false} />);
    expect(notes('i1')).toHaveTextContent('Counted 9. After that 3 went out, so stock was set to 6.');
  });

  const approve = async (answer) => {
    approveStockCount.mockImplementation(() => ok(answer));
    show(<CountReview count={COUNT} canApprove showValue={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Approve and fix stock' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Approve and fix stock' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  };

  it('tells the owner how many lines changed since Submit', async () => {
    await approve({ ...COUNT, status: 'approved', changedSinceSubmit: 2 });
    expect(await screen.findByTestId('count-changed')).toHaveTextContent('The differences of 2 products changed');
  });

  it.each([[0], [undefined]])('says nothing when %s changed', async (changedSinceSubmit) => {
    await approve({ ...COUNT, status: 'approved', changedSinceSubmit });
    expect(screen.queryByTestId('count-changed')).toBeNull();
  });

  it('looks as before with an older server', () => {
    const old = COUNT.lines.map(({ itemId, itemName, expectedQuantity, countedQuantity }) => ({ itemId, itemName, expectedQuantity, countedQuantity }));
    expect(countSummary(old)).toMatchObject({ againCount: 0, differenceCount: 2 });
    show(<CountReview count={{ ...COUNT, lines: old }} canApprove showValue={false} />);
    expect(screen.queryByTestId('count-again-note')).toBeNull();
    expect(screen.queryByTestId('count-moved')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Count again/ })).toBeNull();
  });
});
