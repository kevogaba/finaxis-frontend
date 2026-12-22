import { describe, expect, it } from 'vitest';
import { proposeOffer, versionOffers, type VersionOfferInput } from './pack-rules';

const base: VersionOfferInput = {
  status: 'DRAFT',
  isAuthor: true,
  isSubmitter: false,
  canPropose: true,
  canApprove: false,
  packRetired: false,
};

const kinds = (offers: ReturnType<typeof versionOffers>) => offers.map((offer) => offer.kind);

describe('versionOffers', () => {
  it('offers edit, submit and withdraw to the author of a draft', () => {
    expect(kinds(versionOffers(base))).toEqual(['edit', 'submit', 'withdraw']);
    expect(versionOffers(base).every((offer) => offer.enabled)).toBe(true);
  });

  it('offers nothing on a draft to anyone else', () => {
    expect(versionOffers({ ...base, isAuthor: false })).toEqual([]);
  });

  it('keeps withdraw open on a retired pack, and says why edit and submit are blocked', () => {
    const offers = versionOffers({ ...base, packRetired: true });
    const byKind = Object.fromEntries(offers.map((offer) => [offer.kind, offer]));

    expect(byKind.edit?.enabled).toBe(false);
    expect(byKind.submit?.enabled).toBe(false);
    expect(byKind.submit?.reason).toMatch(/retired/);
    expect(byKind.withdraw?.enabled).toBe(true);
  });

  it('blocks a draft author who no longer holds the propose permission, with the reason', () => {
    const offers = versionOffers({ ...base, canPropose: false });

    expect(offers.every((offer) => !offer.enabled && offer.reason !== null)).toBe(true);
  });

  it('offers approve, return and reject to a checker of a pending version', () => {
    const offers = versionOffers({
      ...base,
      status: 'PENDING_APPROVAL',
      isAuthor: false,
      canApprove: true,
    });

    expect(kinds(offers)).toEqual(['approve', 'return', 'reject']);
    expect(offers.every((offer) => offer.enabled)).toBe(true);
  });

  it('shows the author and the submitter why they cannot decide a pending version', () => {
    const author = versionOffers({ ...base, status: 'PENDING_APPROVAL', canApprove: true });
    const submitter = versionOffers({
      ...base,
      status: 'PENDING_APPROVAL',
      isAuthor: false,
      isSubmitter: true,
      canApprove: true,
    });

    expect(author.every((offer) => !offer.enabled && offer.reason?.includes('You proposed'))).toBe(
      true,
    );
    expect(
      submitter.every((offer) => !offer.enabled && offer.reason?.includes('You submitted')),
    ).toBe(true);
  });

  it('blocks approval on a retired pack but keeps return and reject open', () => {
    const offers = versionOffers({
      ...base,
      status: 'PENDING_APPROVAL',
      isAuthor: false,
      canApprove: true,
      packRetired: true,
    });
    const byKind = Object.fromEntries(offers.map((offer) => [offer.kind, offer]));

    expect(byKind.approve?.enabled).toBe(false);
    expect(byKind.return?.enabled).toBe(true);
    expect(byKind.reject?.enabled).toBe(true);
  });

  it('offers nothing for a version that has moved on, or to a holder who cannot approve', () => {
    expect(versionOffers({ ...base, status: 'APPROVED' })).toEqual([]);
    expect(versionOffers({ ...base, status: 'PENDING_APPROVAL', isAuthor: false })).toEqual([]);
  });
});

describe('proposeOffer', () => {
  const open = { id: 'v', versionNumber: 3, status: 'DRAFT' as const };

  it('enables a proposal on an active pack with no version in preparation', () => {
    expect(proposeOffer({ packStatus: 'ACTIVE', canPropose: true, openVersion: null })).toEqual({
      enabled: true,
      reason: null,
    });
  });

  it('says why a proposal is refused, in the platform order', () => {
    expect(
      proposeOffer({ packStatus: 'ACTIVE', canPropose: false, openVersion: null }).enabled,
    ).toBe(false);
    expect(
      proposeOffer({ packStatus: 'RETIRED', canPropose: true, openVersion: null }).reason,
    ).toMatch(/retired/);
    expect(proposeOffer({ packStatus: 'ACTIVE', canPropose: true, openVersion: open }).reason).toBe(
      'Version 3 is still draft. Finish or withdraw it first.',
    );
  });
});
