import { describe, it, expect } from 'vitest';
import { branchCountState } from '../navigation/branchSelection';

const open = (id) => ({ _id: id, name: id, isActive: true });

describe('branchCountState', () => {
  it('one open and one closed branch is a single-branch shop', () => {
    const s = branchCountState([open('b1'), { _id: 'b2', isActive: false }], 'ready');
    expect(s).toMatchObject({ activeCount: 1, isSingleBranch: true, isMultiBranch: false, isLoading: false });
    expect(s.activeBranches.map((b) => b._id)).toEqual(['b1']);
  });

  it('two open branches is multi-branch', () => {
    expect(branchCountState([open('b1'), open('b2')], 'ready')).toMatchObject({
      activeCount: 2,
      isMultiBranch: true,
      isSingleBranch: false,
    });
  });

  it('while loading it is neither, so nothing shows and then vanishes', () => {
    const s = branchCountState([], 'loading');
    expect(s).toMatchObject({ isLoading: true, isMultiBranch: false, isSingleBranch: false });
  });

  it('fails open when the list could not load', () => {
    expect(branchCountState([], 'error')).toMatchObject({ isMultiBranch: true, isSingleBranch: false });
  });

  it('treats a missing status as ready (hand-built test values)', () => {
    expect(branchCountState([open('b1')])).toMatchObject({ isSingleBranch: true, isMultiBranch: false });
    expect(branchCountState(undefined)).toMatchObject({ activeCount: 0, isSingleBranch: true });
  });
});
