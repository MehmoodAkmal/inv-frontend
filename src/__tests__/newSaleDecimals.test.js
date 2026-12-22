import { describe, it, expect } from 'vitest';
import { newSaleErrors } from '../pages/sales/newSaleRules';

// The manual "Record new sale" form takes decimals for kg and litre like the Counter.

const ITEMS = [
  { _id: 'rice', name: 'Rice', unit: 'kg' },
  { _id: 'oil', name: 'Oil', unit: 'litre' },
  { _id: 'urea', name: 'Urea', unit: 'bag' },
];
const values = { branchId: 'b1', paymentType: 'cash', customerId: '', discount: '0', amountPaid: '', note: '' };
const line = (itemId, quantity) => ({ key: 0, itemId, quantity, sellingPrice: '100' });
const check = (l) => newSaleErrors(values, [l], { isAdmin: true, items: ITEMS });

describe('new sale quantity by unit', () => {
  it('accepts up to 3 decimals for kg and litre', () => {
    expect(check(line('rice', '2.5'))).toEqual({});
    expect(check(line('oil', '0.125'))).toEqual({});
    expect(check(line('rice', '0.001'))).toEqual({});
  });
  it('refuses a 4th decimal, zero and a fraction of a bag', () => {
    expect(check(line('rice', '1.2345'))).toEqual({ 'line.0.quantity': 'validation.qtyDecimals' });
    expect(check(line('rice', '0'))).toEqual({ 'line.0.quantity': 'validation.qtyMin' });
    expect(check(line('urea', '1.5'))).toEqual({ 'line.0.quantity': 'validation.qtyUnit' });
    expect(check(line('urea', '3'))).toEqual({});
  });
  it('still asks for a quantity, and treats an unknown item as whole numbers', () => {
    expect(check(line('rice', ''))).toHaveProperty(['line.0.quantity']);
    expect(newSaleErrors(values, [line('rice', '1.5')], { isAdmin: true })).toHaveProperty(['line.0.quantity']);
  });
});
