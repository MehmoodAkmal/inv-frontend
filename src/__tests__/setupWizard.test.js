import { describe, it, expect, vi } from 'vitest';
import { DONE, finishedCount, nextStepAfter, orderedSteps, resumeStep, stepState } from '../pages/setup/setupUtils';
import { copyToAllBranches, countEntered, rowsToSave, setCell } from '../pages/setup/openingStockUtils';
import { runImport } from '../pages/setup/runImport';
import { readImport } from '../pages/setup/csvImport';

const steps = (done = [], skipped = []) =>
  ['business', 'branches', 'products', 'openingStock', 'team', 'firstSale'].map((key) => ({
    key,
    done: done.includes(key),
    skipped: skipped.includes(key),
    optional: key === 'team' || key === 'firstSale',
  }));

describe('setup wizard: where to resume', () => {
  it('opens at the first step that is neither done nor skipped', () => {
    expect(resumeStep(steps([]))).toBe('business');
    expect(resumeStep(steps(['business']))).toBe('branches');
    expect(resumeStep(steps(['business', 'branches', 'products']))).toBe('openingStock');
    // a later step being done doesn't skip an earlier unfinished one
    expect(resumeStep(steps(['business', 'products', 'openingStock']))).toBe('branches');
    expect(resumeStep(steps(['business', 'branches', 'products', 'openingStock'], ['team']))).toBe('firstSale');
  });

  it('shows the done screen when every step is done or skipped', () => {
    expect(resumeStep(steps(['business', 'branches', 'products', 'openingStock'], ['team', 'firstSale']))).toBe(DONE);
    expect(resumeStep(steps(['business', 'branches', 'products', 'openingStock', 'team', 'firstSale']))).toBe(DONE);
  });

  it('fills in steps the server left out and keeps the wizard order', () => {
    const out = orderedSteps([{ key: 'team', done: true }, { key: 'business', done: true }]);
    expect(out.map((s) => s.key)).toEqual(['business', 'branches', 'products', 'openingStock', 'team', 'firstSale']);
    expect(resumeStep([{ key: 'business', done: true }])).toBe('branches');
    expect(resumeStep(undefined)).toBe('business');
  });

  it('Continue goes to the next step, and after the last one back to anything unfinished', () => {
    const s = steps(['business', 'branches', 'products']);
    expect(nextStepAfter(s, 'business')).toBe('branches');
    expect(nextStepAfter(s, 'team')).toBe('firstSale');
    expect(nextStepAfter(s, 'firstSale')).toBe('openingStock');
    expect(nextStepAfter(steps(['business', 'branches', 'products', 'openingStock'], ['team', 'firstSale']), 'firstSale')).toBe(DONE);
  });

  it('counts done and skipped steps, and labels each step for the list', () => {
    expect(finishedCount(steps(['business', 'branches', 'products'], ['team']))).toBe(4);
    const s = steps(['business'], ['team']);
    expect(stepState(s[0], 'products')).toBe('done');
    expect(stepState(s[2], 'products')).toBe('current');
    expect(stepState(s[4], 'products')).toBe('skipped');
    expect(stepState(s[3], 'products')).toBe('next');
  });
});

describe('opening stock grid', () => {
  const items = [
    { _id: 'i1', name: 'Urea', costPrice: 4200 },
    { _id: 'i2', name: 'Seed', costPrice: 900 },
  ];

  it('copies one branch to all the others (cost defaults to the product cost)', () => {
    let g = setCell({}, 'b1', 'i1', { qty: '10' });
    g = setCell(g, 'b1', 'i2', { qty: '5', cost: '950' });
    g = setCell(g, 'b2', 'i1', { qty: '99' });
    const out = copyToAllBranches(g, 'b1', ['b1', 'b2', 'b3'], items);
    expect(out.b2).toEqual({ i1: { qty: '10', cost: '4200' }, i2: { qty: '5', cost: '950' } });
    expect(out.b3).toEqual(out.b2);
    expect(out.b2).not.toBe(out.b3); // separate copies: editing one branch doesn't change another
    expect(out.b1).toEqual(g.b1);
    expect(countEntered(out, 'b3', items)).toBe(2);
  });

  it('saves only rows with a quantity above 0, with the cost entered', () => {
    let g = setCell({}, 'b1', 'i1', { qty: '10' });
    g = setCell(g, 'b1', 'i2', { qty: '0' });
    g = setCell(g, 'b2', 'i2', { qty: '3', cost: '' });
    expect(rowsToSave(g, ['b1', 'b2'], items)).toEqual([
      { branchId: 'b1', itemId: 'i1', quantity: 10, costPrice: 4200 },
      { branchId: 'b2', itemId: 'i2', quantity: 3 },
    ]);
  });
});

describe('import runner', () => {
  it('creates missing categories once, then products one by one, and reports what was skipped', async () => {
    const check = readImport(
      'name,category,unit,cost price,selling price\nUrea,Fertilizer,bag,4200,4900\nDAP,fertilizer,bag,9000,9800\nBad,,bag,1,2\nSeed,Seeds,kg,100,150',
      { names: [] }
    );
    const api = {
      createCategory: vi.fn(async ({ name }) => ({ data: { data: { _id: `c-${name}`, name } } })),
      createItem: vi.fn(async (body) => {
        if (body.name === 'Seed') throw { response: { data: { message: 'SKU already in use' } } };
        return { data: { data: body } };
      }),
    };
    const progress = [];
    const res = await runImport({ rows: check.rows, categories: [{ _id: 'c1', name: 'Seeds' }], api, onProgress: (p) => progress.push(p) });

    expect(api.createCategory).toHaveBeenCalledTimes(1);
    expect(api.createCategory).toHaveBeenCalledWith({ name: 'Fertilizer' });
    expect(api.createItem.mock.calls.map((c) => [c[0].name, c[0].categoryId])).toEqual([
      ['Urea', 'c-Fertilizer'],
      ['DAP', 'c-Fertilizer'],
      ['Seed', 'c1'],
    ]);
    expect(res.created.map((c) => c.name)).toEqual(['Urea', 'DAP']);
    expect(res.skipped.map((s) => [s.line, s.message ?? s.error.key])).toEqual([
      [4, 'setup.import.errors.categoryMissing'],
      [5, 'SKU already in use'],
    ]);
    expect(progress.at(-1)).toEqual({ done: 4, total: 4 });
  });
});
