import { describe, it, expect } from 'vitest';
import { lineTotal, newSaleBody, saleTotals } from '../pages/sales/newSaleRules';

// Results of lineAmount(quantity, price) in backend/src/utils/quantity.js, made
// by running it. The two must give the same money, or the server refuses the sale.
const SERVER = [
  [0.235, 145, 34.08], // plain maths gives 34.07
  [2.5, 19.99, 49.98], // plain maths gives 49.97
  [1.005, 100, 100.5],
  [0.145, 100, 14.5],
  [0.07, 50.5, 3.54],
  [0.615, 190, 116.85],
  [0.333, 99.99, 33.3],
  [0.001, 1, 0],
  [0.001, 5, 0.01],
  [12.345, 1234.5, 15239.9],
  [1.255, 340, 426.7],
  [1000, 0.35, 350],
  [3, 99.99, 299.97],
  [3, 1.005, 3.01], // whole quantity: plain rounding, like the server
  [0, 100, 0],
  [2, 0, 0],
];

describe('manual sale line total', () => {
  it.each(SERVER)('%s x %s = %s, like the server', (quantity, sellingPrice, total) => {
    expect(lineTotal({ quantity, sellingPrice })).toBe(total);
    expect(lineTotal({ quantity: String(quantity), sellingPrice: String(sellingPrice) })).toBe(total);
  });

  it('is 0 while a box is empty', () => {
    expect(lineTotal({ quantity: '', sellingPrice: '' })).toBe(0);
  });

  it('is what a cash sale sends as paid', () => {
    const values = { paymentType: 'cash', discount: '0', amountPaid: '' };
    const lines = [{ quantity: '0.235', sellingPrice: '145' }, { quantity: '2.5', sellingPrice: '19.99' }];
    expect(saleTotals(values, lines).totalAmount).toBe(84.06);
    expect(newSaleBody(values, lines).amountPaid).toBe(84.06);
  });
});
