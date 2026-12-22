import { describe, it, expect } from 'vitest';
import {
  floorQty,
  fmtQty,
  minQty,
  qtyDecimals,
  qtyInputMode,
  qtyProblem,
  qtyStep,
  roundQty,
  sanitizeQty,
  unitAllowsDecimals,
} from '../utils/quantity';
import { toQty } from '../pages/stock/stockShared';
import { refundFor, returnableItems } from '../pages/sales/returnUtils';
import { countSummary, lineDifference } from '../pages/stock/counts/countUtils';
import { receiveSummary, validateTransfer } from '../pages/stock/transfers/transferUtils';
import { validateAdjustment } from '../pages/stock/adjustments/adjustmentUtils';
import { counterProblem } from '../pages/counter/checkoutRules';
import { cartReducer, emptyCart } from '../pages/counter/useCart';

describe('quantity helpers', () => {
  it('only kg and litre take decimals', () => {
    expect(unitAllowsDecimals('kg')).toBe(true);
    expect(unitAllowsDecimals('litre')).toBe(true);
    for (const u of ['piece', 'bag', 'box', '', undefined]) expect(unitAllowsDecimals(u)).toBe(false);
    expect(qtyDecimals('kg')).toBe(3);
    expect(qtyDecimals('bag')).toBe(0);
    expect(qtyInputMode('litre')).toBe('decimal');
    expect(qtyInputMode('piece')).toBe('numeric');
  });

  it('rounds to 3 decimals and shows no trailing zeros', () => {
    expect(roundQty(0.1 + 0.2)).toBe(0.3);
    expect(fmtQty(2.5)).toBe('2.5');
    expect(fmtQty(12)).toBe('12');
    expect(fmtQty(0.1 + 0.2)).toBe('0.3');
    expect(fmtQty(12.3754)).toBe('12.375');
    expect(fmtQty(-0)).toBe('0');
  });

  it('cleans what is typed for each unit', () => {
    expect(sanitizeQty('2.5', 'kg')).toBe('2.5');
    expect(sanitizeQty('2,5', 'kg')).toBe('2.5');
    expect(sanitizeQty('1.23456', 'litre')).toBe('1.234');
    expect(sanitizeQty('1.2.3', 'kg')).toBe('1.23');
    expect(sanitizeQty('abc4', 'kg')).toBe('4');
    expect(sanitizeQty('2.', 'kg')).toBe('2.');
    expect(sanitizeQty('2.5', 'bag')).toBe('25');
    expect(sanitizeQty('x7', 'piece')).toBe('7');
  });

  it('knows the step, the smallest amount and what to round stock down to', () => {
    expect(qtyStep('kg')).toBe(0.5);
    expect(qtyStep('piece')).toBe(1);
    expect(minQty('kg')).toBe(0.001);
    expect(minQty('box')).toBe(1);
    expect(floorQty(20.7, 'piece')).toBe(20);
    expect(floorQty(20.7, 'kg')).toBe(20.7);
    expect(floorQty(0.3, 'kg')).toBe(0.3);
  });

  it('says what is wrong with a quantity for its unit', () => {
    expect(qtyProblem(2.5, 'kg')).toBeNull();
    expect(qtyProblem(2, 'piece')).toBeNull();
    expect(qtyProblem(2.5, 'piece')).toBe('qtyUnit');
    expect(qtyProblem(0.0004, 'kg')).toBe('qtyMin');
    expect(qtyProblem(1.2345, 'kg')).toBe('qtyDecimals');
    expect(qtyProblem(0, 'kg')).toBe('qtyMin');
  });
});

describe('quantities in stock screens', () => {
  it('toQty accepts up to 3 decimals', () => {
    expect(toQty('12.375')).toBe(12.375);
    expect(toQty('0')).toBe(0);
    expect(toQty('')).toBeNull();
    expect(toQty('1.2345')).toBeNull();
    expect(toQty('-1')).toBeNull();
  });

  it('a count of 12.375 against 12.5 is a difference of -0.125 without float noise', () => {
    expect(lineDifference({ countedQuantity: 12.375, expectedQuantity: 12.5 })).toBe(-0.125);
    const s = countSummary([
      { itemId: 'a', itemName: 'Sugar', expectedQuantity: 0.3, countedQuantity: 0.1 },
      { itemId: 'b', itemName: 'Rice', expectedQuantity: 0.1, countedQuantity: 0.2 },
    ]);
    expect(s.netQty).toBe(-0.1);
  });

  it('an adjustment can be 0.5 but not 0', () => {
    expect(validateAdjustment({ branchId: 'b', itemId: 'i', direction: 'add', quantity: 0.5, reason: 'found' }).quantity).toBeUndefined();
    expect(validateAdjustment({ branchId: 'b', itemId: 'i', direction: 'add', quantity: 0, reason: 'found' }).quantity).toBeTruthy();
    expect(
      validateAdjustment({ branchId: 'b', itemId: 'i', direction: 'remove', quantity: 2.5, available: 2, reason: 'lost' }).quantity
    ).toBe('adjustments.errors.tooMany');
  });

  it('a transfer of 1.5 kg is fine and arriving short by 0.5 is a shortfall', () => {
    const lines = [{ itemId: 'a', quantity: '1.5', available: 3 }];
    expect(validateTransfer({ fromBranchId: 'x', toBranchId: 'y', lines }).lines).toEqual({});
    const r = receiveSummary([{ itemId: 'a', itemName: 'Sugar', quantity: 1.5 }], { a: '1' });
    expect(r.lines[0].shortfall).toBe(0.5);
    expect(r.valid).toBe(true);
    expect(receiveSummary([{ itemId: 'a', quantity: 1.5 }], { a: '1.6' }).valid).toBe(false);
  });

  it('returns 1.25 of 2.5 kg and works the refund without float noise', () => {
    const sale = {
      subtotal: 49.98,
      discount: 0,
      totalAmount: 49.98,
      returnedAmount: 0,
      items: [{ itemId: 'a', itemName: 'Sugar', quantity: 2.5, returnedQuantity: 0, sellingPrice: 19.99 }],
    };
    const [item] = returnableItems(sale);
    expect(item.max).toBe(2.5);
    expect(refundFor(sale, { a: 1.25 }).refund).toBe(24.99);
    expect(refundFor(sale, { a: 2.5 }).completes).toBe(true);
    const part = { ...sale, items: [{ ...sale.items[0], returnedQuantity: 1.1 }] };
    expect(returnableItems(part)[0].max).toBe(1.4);
  });
});

describe('Counter quantity rules', () => {
  const totals = { total: 10, subtotal: 10, discount: 0, count: 1 };
  const payment = { type: 'cash', given: '', paidNow: '', customerId: null };
  const line = (qty, unit) => ({ itemId: 'a', name: 'X', unit, qty, price: 10, listPrice: 10 });
  const run = (lines) => counterProblem({ lines, branchId: 'b1', totals, payment });

  it('lets a decimal quantity of kg go through to payment', () => {
    expect(run([line(2.5, 'kg')])).toBeNull();
    expect(run([line(0.125, 'litre')])).toBeNull();
  });

  it('refuses a fraction of a piece, more than 3 decimals and zero', () => {
    expect(run([line(2.5, 'piece')])).toBe('badQuantity');
    expect(run([line(1.2345, 'kg')])).toBe('badQuantity');
    expect(run([line(0, 'kg')])).toBe('badQuantity');
  });

  it('still reports the other problems (no branch, empty cart, cash short)', () => {
    expect(counterProblem({ lines: [line(1, 'piece')], branchId: '', totals, payment })).toBe('noBranch');
    expect(counterProblem({ lines: [], branchId: 'b1', totals, payment })).toBe('emptyCart');
    expect(counterProblem({ lines: [line(1, 'piece')], branchId: 'b1', totals, payment: { ...payment, given: '5' } })).toBe('notEnoughCash');
  });

  it('cart: kg goes by 0.5 and takes typed decimals, piece stays whole', () => {
    let cart = emptyCart();
    cart = cartReducer(cart, { type: 'add', item: { id: 'k', name: 'Sugar', unit: 'kg', sellingPrice: 100 } });
    cart = cartReducer(cart, { type: 'add', item: { id: 'p', name: 'Soap', unit: 'piece', sellingPrice: 50 } });
    cart = cartReducer(cart, { type: 'step', itemId: 'k', delta: 1 });
    expect(cart.lines.find((l) => l.itemId === 'k').qty).toBe(1.5);
    cart = cartReducer(cart, { type: 'setQty', itemId: 'k', qty: 0.25 });
    expect(cart.lines.find((l) => l.itemId === 'k').qty).toBe(0.25);
    cart = cartReducer(cart, { type: 'setQty', itemId: 'p', qty: 2.7 });
    expect(cart.lines.find((l) => l.itemId === 'p').qty).toBe(2);
    cart = cartReducer(cart, { type: 'setQty', itemId: 'k', qty: 0 });
    expect(cart.lines.find((l) => l.itemId === 'k').qty).toBe(0.25);
    // 0.25 - 0.5 goes below the smallest amount: the line is removed
    cart = cartReducer(cart, { type: 'step', itemId: 'k', delta: -1 });
    expect(cart.lines.some((l) => l.itemId === 'k')).toBe(false);
  });

  it('cart: 0.1 + 0.2 style sums stay clean', () => {
    let cart = emptyCart();
    cart = cartReducer(cart, { type: 'add', item: { id: 'k', name: 'Oil', unit: 'litre', sellingPrice: 10 } });
    cart = cartReducer(cart, { type: 'setQty', itemId: 'k', qty: 0.1 });
    cart = cartReducer(cart, { type: 'setQty', itemId: 'k', qty: 0.3 });
    cart = cartReducer(cart, { type: 'step', itemId: 'k', delta: 1 });
    expect(cart.lines[0].qty).toBe(0.8);
  });
});
