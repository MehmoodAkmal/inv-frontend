import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, within, act } from '@testing-library/react';
import { setLanguage } from '../i18n';
import StockTable from '../pages/stock/StockTable';
import { buildStockRows, filterStockRows } from '../pages/stock/stockUtils';

const items = [
  { _id: 'i1', name: 'Urea', sku: 'U1', unit: 'bag', reorderLevel: 5, isActive: true },
  { _id: 'i2', name: 'Sugar', sku: 'S1', unit: 'kg', reorderLevel: 5, isActive: true },
  { _id: 'i3', name: 'Salt', sku: 'T1', unit: 'bag', reorderLevel: 5, isActive: true },
];
const stock = [
  // Urea: 0 in Gulberg, 40 in Main: total fine
  { itemId: 'i1', branchId: 'g', quantity: 0 },
  { itemId: 'i1', branchId: 'm', quantity: 40 },
  // Sugar: 2 + 1.5 = 3.5 total, at or below 5: Low
  { itemId: 'i2', branchId: 'g', quantity: 2 },
  { itemId: 'i2', branchId: 'm', quantity: 1.5 },
  // Salt: nothing anywhere: Out
  { itemId: 'i3', branchId: 'g', quantity: 0 },
  { itemId: 'i3', branchId: 'm', quantity: 0 },
];

describe('Stock levels status comes from the product total', () => {
  const rows = buildStockRows(items, stock, ['g', 'm']);
  const by = (name) => rows.find((r) => r.name === name);

  it('is Out only when the total is 0', () => {
    expect(by('Urea').isOut).toBe(false);
    expect(by('Urea').isLow).toBe(false);
    expect(by('Salt').isOut).toBe(true);
    expect(by('Sugar').isOut).toBe(false);
  });

  it('is Low by the total, with a decimal total', () => {
    expect(by('Sugar').total).toBe(3.5);
    expect(by('Sugar').isLow).toBe(true);
    expect(by('Sugar').totalLevel).toBe('low');
  });

  it('remembers which branch is short while the total is fine', () => {
    expect(by('Urea').branchLow).toEqual({ g: true, m: false });
  });

  it('counts for the chips and filters use the total', () => {
    expect(rows.filter((r) => r.isOut)).toHaveLength(1);
    expect(rows.filter((r) => r.isLow)).toHaveLength(2);
    expect(filterStockRows(rows, { quick: 'out' }).map((r) => r.name)).toEqual(['Salt']);
    expect(filterStockRows(rows, { quick: 'low' }).map((r) => r.name).sort()).toEqual(['Salt', 'Sugar']);
  });

  it('one branch picked: total equals that branch', () => {
    const one = buildStockRows(items, stock, ['g']);
    expect(one.find((r) => r.name === 'Urea').isOut).toBe(true);
  });
});

describe('Stock table tint', () => {
  beforeEach(async () => {
    await act(() => setLanguage('en'));
  });

  it('a short branch is amber (not red) when the total is fine, and the badge says In stock', () => {
    const rows = buildStockRows(items, stock, ['g', 'm']);
    const columns = [
      { id: 'g', name: 'Gulberg', colorClass: 'bg-primary' },
      { id: 'm', name: 'Main', colorClass: 'bg-success' },
    ];
    render(<StockTable rows={rows} columns={columns} onOpen={() => {}} />);
    const urea = screen.getAllByText('Urea')[0].closest('tr');
    const cells = within(urea).getAllByText(/^(0|40)$/);
    const zero = cells.find((c) => c.textContent === '0');
    expect(zero.className).toContain('text-warning');
    expect(zero.className).not.toContain('text-danger');
    const salt = screen.getAllByText('Salt')[0].closest('tr');
    expect(within(salt).getAllByText('0')[0].className).toContain('text-danger');
    expect(within(urea).queryByText('Out of stock')).not.toBeInTheDocument();
    expect(within(salt).getByText('Out of stock')).toBeInTheDocument();
  });
});
