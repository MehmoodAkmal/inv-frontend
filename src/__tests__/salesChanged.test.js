import { describe, it, expect, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { SALES_CHANGED_KEYS, refreshAfterSale } from '../utils/salesChanged';

describe('refreshAfterSale', () => {
  it('marks every query a sale changes as stale', () => {
    const qc = { invalidateQueries: vi.fn() };
    refreshAfterSale(qc);
    const keys = qc.invalidateQueries.mock.calls.map(([arg]) => arg.queryKey);
    expect(keys).toEqual([['home'], ['sales'], ['stock'], ['reports'], ['branches'], ['branchPage'], ['dayClose'], ['setup']]);
    expect(keys).toEqual(SALES_CHANGED_KEYS);
  });

  it('does nothing without a query client', () => {
    expect(() => refreshAfterSale(null)).not.toThrow();
    expect(() => refreshAfterSale(undefined)).not.toThrow();
  });

  it('makes cached Home, stock and report data stale, and leaves other data alone', () => {
    const qc = new QueryClient();
    qc.setQueryData(['home', 'summary', 'all'], { today: 1 });
    qc.setQueryData(['stock', 'levels'], []);
    qc.setQueryData(['reports', 'month'], {});
    qc.setQueryData(['items'], []);
    refreshAfterSale(qc);
    expect(qc.getQueryState(['home', 'summary', 'all']).isInvalidated).toBe(true);
    expect(qc.getQueryState(['stock', 'levels']).isInvalidated).toBe(true);
    expect(qc.getQueryState(['reports', 'month']).isInvalidated).toBe(true);
    expect(qc.getQueryState(['items']).isInvalidated).toBe(false);
  });
});
