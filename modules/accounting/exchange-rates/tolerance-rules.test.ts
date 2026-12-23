import { describe, expect, it } from 'vitest';
import type { Tolerance } from './tolerance-contract';
import {
  ageText,
  approveToleranceDescription,
  bandText,
  checkStateText,
  retireToleranceDescription,
  toleranceDecisionOffers,
  toleranceTitle,
  type ApprovedTolerances,
} from './tolerance-rules';

const ME = 'd1000000-0000-4000-8000-000000000001';
const OTHER = 'd1000000-0000-4000-8000-000000000002';
const THIRD = 'd1000000-0000-4000-8000-000000000003';

const PENDING: Tolerance = {
  id: 'eb000000-0000-4000-8000-000000000001',
  currencyCode: null,
  bandBps: 25,
  maxRateAgeDays: 3,
  status: 'PENDING',
  proposedBy: OTHER,
  proposedAt: '2026-09-07T05:00:00Z',
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
  retiredBy: null,
  retiredAt: null,
};
const approvedBy = (decidedBy: string, over: Partial<Tolerance> = {}): Tolerance => ({
  ...PENDING,
  id: 'eb000000-0000-4000-8000-000000000002',
  bandBps: 50,
  status: 'APPROVED',
  decidedBy,
  ...over,
});
const known = (...tolerances: Tolerance[]): ApprovedTolerances => ({ known: true, tolerances });
const UNKNOWN: ApprovedTolerances = { known: false };

const wide = (permissions: readonly string[]) => ({ permissions, tenantPermissions: permissions });
const APPROVER = wide(['exchange_rate.view', 'exchange_rate_tolerance.approve']);
const BOTH = wide([
  'exchange_rate.view',
  'exchange_rate_tolerance.approve',
  'exchange_rate_tolerance.propose',
]);

describe('texts', () => {
  it('shows the band as a percentage and in basis points', () => {
    expect(bandText({ bandBps: 50 })).toBe('0.5% (50 basis points)');
    expect(bandText({ bandBps: 1 })).toBe('0.01% (1 basis point)');
  });
  it('says how old the approved rate may be', () => {
    expect([0, 1, 7].map((maxRateAgeDays) => ageText({ maxRateAgeDays }))).toEqual([
      'Same day only',
      'Up to 1 day old',
      'Up to 7 days old',
    ]);
  });
  it('names the default and a currency’s own', () => {
    expect(toleranceTitle({ currencyCode: null })).toBe('Default tolerance');
    expect(toleranceTitle({ currencyCode: 'USD' })).toBe('USD tolerance');
  });
});

describe('toleranceDecisionOffers', () => {
  it('blocks the proposer from approving and rejecting, and lets them withdraw', () => {
    const offers = toleranceDecisionOffers({ ...PENDING, proposedBy: ME }, known(), ME, BOTH);
    expect(offers.map((offer) => [offer.kind, offer.reason !== null])).toEqual([
      ['approve', true],
      ['reject', true],
      ['withdraw', false],
    ]);
  });

  it('blocks only the approval for whoever approved the one in force', () => {
    expect(toleranceDecisionOffers(PENDING, known(approvedBy(ME)), ME, APPROVER)).toEqual([
      {
        kind: 'approve',
        reason: 'You approved the tolerance this one replaces, so someone else must approve it.',
      },
      { kind: 'reject', reason: null },
    ]);
  });

  it('ignores another currency’s approver, and an unread one', () => {
    const usd = approvedBy(ME, { currencyCode: 'USD' });
    for (const approved of [known(usd, approvedBy(THIRD)), UNKNOWN]) {
      const [approve] = toleranceDecisionOffers(PENDING, approved, ME, APPROVER);
      expect(approve).toEqual({ kind: 'approve', reason: null });
    }
  });

  it('offers retiring to anyone who can approve but its approver, its proposer included', () => {
    const retire = (row: Tolerance) => toleranceDecisionOffers(row, UNKNOWN, ME, APPROVER);
    expect(retire(approvedBy(OTHER, { proposedBy: ME }))).toEqual([
      { kind: 'retire', reason: null },
    ]);
    expect(retire(approvedBy(ME))).toEqual([
      {
        kind: 'retire',
        reason: 'You approved this tolerance, so someone else must retire it.',
      },
    ]);
  });

  it('offers nothing on a closed one, or to a reader', () => {
    expect(toleranceDecisionOffers({ ...PENDING, status: 'RETIRED' }, known(), ME, BOTH)).toEqual(
      [],
    );
    expect(toleranceDecisionOffers(PENDING, known(), ME, wide(['exchange_rate.view']))).toEqual([]);
  });
});

describe('approveToleranceDescription', () => {
  it('says that the first default switches the check on', () => {
    expect(approveToleranceDescription(PENDING, known())).toMatch(
      /^The default tolerance becomes 0\.25% \(25 basis points\) of an approved rate up to 3 days old\. This switches the check on/,
    );
  });
  it('names the one it replaces', () => {
    expect(approveToleranceDescription(PENDING, known(approvedBy(OTHER)))).toContain(
      'It replaces the one in force, 0.5% (50 basis points), which is then retired.',
    );
  });
  it('says that a currency’s own does nothing without a default', () => {
    const usd = { ...PENDING, currencyCode: 'USD' };
    const nothing = 'It does nothing until a default tolerance is approved.';
    expect(approveToleranceDescription(usd, known())).toContain(nothing);
    expect(approveToleranceDescription(usd, known(approvedBy(OTHER)))).not.toContain(nothing);
  });
  it('claims nothing it could not read', () => {
    expect(approveToleranceDescription(PENDING, UNKNOWN)).toContain(
      'It replaces the one in force, if there is one.',
    );
  });
});

describe('retiring and the check', () => {
  it('says that retiring the default switches the check off', () => {
    expect(retireToleranceDescription({ currencyCode: null })).toMatch(/switches the check off/);
    expect(retireToleranceDescription({ currencyCode: 'USD' })).toBe(
      'USD then follows the default tolerance, if there is one.',
    );
  });
  it('reads the check’s state from the default alone', () => {
    expect(checkStateText(known(approvedBy(OTHER, { currencyCode: 'USD' })))).toMatch(
      /^Journals aren't being checked/,
    );
    expect(checkStateText(known(approvedBy(OTHER)))).toBe(
      'Journals are being checked. The default tolerance is 0.5% (50 basis points) of an approved rate up to 3 days old.',
    );
    expect(checkStateText(UNKNOWN)).toMatch(/^We couldn't read/);
  });
});
