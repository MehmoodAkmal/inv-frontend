import { describe, it, expect } from 'vitest';
import { changedKeys, changedModules } from '../pages/permissions/permissionDiff';

const catalog = { sales: ['view', 'create'], stock: ['view'] };

describe('permissionDiff', () => {
  it('finds nothing when both sides match', () => {
    const perms = { sales: { view: true, create: false }, stock: { view: true } };
    expect(changedKeys(catalog, perms, structuredClone(perms))).toEqual([]);
    expect(changedModules(catalog, perms, perms).size).toBe(0);
  });

  it('treats a missing module or action as off', () => {
    expect(changedKeys(catalog, {}, { sales: { view: false }, stock: {} })).toEqual([]);
    expect(changedKeys(catalog, undefined, { sales: { create: undefined } })).toEqual([]);
  });

  it('lists each changed action as module.action', () => {
    const saved = { sales: { view: true, create: false }, stock: { view: false } };
    const current = { sales: { view: false, create: false }, stock: { view: true } };
    expect(changedKeys(catalog, saved, current)).toEqual(['sales.view', 'stock.view']);
    expect([...changedModules(catalog, saved, current)]).toEqual(['sales', 'stock']);
  });

  it('ignores keys that are not in the catalog', () => {
    expect(changedKeys(catalog, {}, { sales: { fly: true }, extra: { view: true } })).toEqual([]);
  });

  it('copes with an empty catalog', () => {
    expect(changedKeys(undefined, {}, { sales: { view: true } })).toEqual([]);
  });
});
