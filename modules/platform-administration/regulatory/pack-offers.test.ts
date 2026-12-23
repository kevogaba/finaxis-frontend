import { describe, expect, it } from 'vitest';
import { proposal, versionActs, type VersionActInput } from './pack-rules';

const base: VersionActInput = {
  status: 'DRAFT',
  isAuthor: true,
  isSubmitter: false,
  canPropose: true,
  canApprove: false,
  packRetired: false,
};

const NOTHING = { acts: [], note: null };

describe('versionActs', () => {
  it('offers submit, edit and withdraw to the author of a draft', () => {
    expect(versionActs(base)).toEqual({ acts: ['submit', 'edit', 'withdraw'], note: null });
  });

  it('offers nothing on a draft to anyone else, or to an author who no longer may propose', () => {
    expect(versionActs({ ...base, isAuthor: false })).toEqual(NOTHING);
    expect(versionActs({ ...base, canPropose: false })).toEqual(NOTHING);
  });

  it('keeps only withdraw open on a draft of a retired pack', () => {
    expect(versionActs({ ...base, packRetired: true })).toEqual({ acts: ['withdraw'], note: null });
  });

  const pending: VersionActInput = {
    ...base,
    status: 'PENDING_APPROVAL',
    isAuthor: false,
    canApprove: true,
  };

  it('offers approve, return and reject to a checker of a pending version', () => {
    expect(versionActs(pending)).toEqual({ acts: ['approve', 'return', 'reject'], note: null });
  });

  it('offers no decision to the author or the submitter, and says someone else must take it', () => {
    expect(versionActs({ ...pending, isAuthor: true })).toEqual({
      acts: [],
      note: 'You proposed this version, so someone else must decide it.',
    });
    expect(versionActs({ ...pending, isSubmitter: true })).toEqual({
      acts: [],
      note: 'You submitted this version, so someone else must decide it.',
    });
  });

  it('closes approval on a retired pack but keeps return and reject open', () => {
    expect(versionActs({ ...pending, packRetired: true })).toEqual({
      acts: ['return', 'reject'],
      note: null,
    });
  });

  it('offers nothing for a version that has moved on, or to a holder who cannot approve', () => {
    expect(versionActs({ ...base, status: 'APPROVED', canApprove: true })).toEqual(NOTHING);
    expect(versionActs({ ...pending, canApprove: false })).toEqual(NOTHING);
    expect(versionActs({ ...pending, isAuthor: true, canApprove: false })).toEqual(NOTHING);
  });
});

describe('proposal', () => {
  const draft = { versionNumber: 3, status: 'DRAFT' as const };

  it('is open on an active pack with no version in preparation', () => {
    expect(proposal({ packStatus: 'ACTIVE', canPropose: true, openVersion: null })).toEqual({
      open: true,
      note: null,
    });
  });

  it('is closed, with nothing said, without the permission or on a retired pack', () => {
    const closed = { open: false, note: null };
    for (const openVersion of [null, draft]) {
      expect(proposal({ packStatus: 'ACTIVE', canPropose: false, openVersion })).toEqual(closed);
      expect(proposal({ packStatus: 'RETIRED', canPropose: true, openVersion })).toEqual(closed);
    }
  });

  it('names the version to finish first', () => {
    expect(proposal({ packStatus: 'ACTIVE', canPropose: true, openVersion: draft })).toEqual({
      open: false,
      note: 'Version 3 is still draft. Finish or withdraw it first.',
    });
  });
});
