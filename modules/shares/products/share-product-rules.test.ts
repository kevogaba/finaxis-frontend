import { describe, expect, it } from 'vitest';
import type { ShareTerms } from './share-product-contract';
import { currentTerms, termChanges, termsActs, withoutComparison } from './share-product-rules';

const PROPOSER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

const terms = (over: Partial<ShareTerms> = {}): ShareTerms => ({
  id: 'v-1',
  productId: 'p-1',
  versionNumber: 1,
  status: 'APPROVED',
  effectiveFrom: '01-01-2026',
  effectiveTo: null,
  currencyCode: 'KES',
  parValue: '100.00',
  minimumPaid: '20000.00',
  transferable: true,
  seizableOnDefault: false,
  mappingSetId: 'set-1',
  regulatorApprovalReference: null,
  proposedBy: PROPOSER,
  proposedAt: '2026-07-02T09:00:00Z',
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
  ...over,
});
const holder = (...codes: string[]) => ({ permissions: codes, tenantPermissions: codes });
const EVERYTHING = holder('share_product.view', 'share_product.propose', 'share_product.approve');
const pending = terms({ status: 'PENDING' });

describe('termChanges', () => {
  it('names each term that differs, before and after', () => {
    const changes = termChanges(
      terms(),
      terms({ minimumPaid: '25000.00', transferable: false, mappingSetId: 'set-2' }),
      (id) => `Name of ${id}`,
    );
    expect(
      changes.map(({ label, before, after }) => [
        label,
        before.replace(/\s/g, ' '),
        after.replace(/\s/g, ' '),
      ]),
    ).toEqual([
      ['Least a member holds', 'KES 20,000.00', 'KES 25,000.00'],
      ['Can be transferred', 'Yes', 'No'],
      ['Account mapping set', 'Name of set-1', 'Name of set-2'],
    ]);
  });

  it('is empty when only the dates differ', () => {
    expect(termChanges(terms(), terms({ effectiveFrom: '01-01-2027' }), String)).toEqual([]);
  });
});

describe('currentTerms', () => {
  it('finds the approved and the pending version', () => {
    const approved = terms({ id: 'v-2' });
    const rejected = terms({ id: 'v-3', status: 'REJECTED' });
    expect(currentTerms([pending, rejected, approved])).toEqual({ approved, pending });
    expect(currentTerms([rejected])).toEqual({ approved: null, pending: null });
  });
});

describe('termsActs', () => {
  it('lets somebody else approve or reject, and never withdraw', () => {
    expect(termsActs(pending, OTHER, EVERYTHING, 'on')).toEqual({ acts: ['approve', 'reject'] });
  });

  it('leaves the proposer to withdraw, and says who approves', () => {
    expect(termsActs(pending, PROPOSER, EVERYTHING, 'on')).toEqual({
      acts: ['withdraw'],
      note: 'You proposed these terms, so someone else must approve them.',
    });
  });

  it('lets the proposer approve once the second person is switched off, and says it is recorded', () => {
    const { acts, note } = termsActs(pending, PROPOSER, EVERYTHING, 'off');
    expect(acts).toEqual(['approve', 'withdraw']);
    expect(note).toMatch(/high-severity/);
  });

  it('offers approval without a note when the setting is unreadable: the platform decides', () => {
    expect(termsActs(pending, PROPOSER, EVERYTHING, 'unknown')).toEqual({
      acts: ['approve', 'withdraw'],
    });
  });

  it('needs the permission, whatever the setting says', () => {
    const proposes = holder('share_product.view', 'share_product.propose');
    expect(termsActs(pending, PROPOSER, proposes, 'off').acts).toEqual(['withdraw']);
    expect(termsActs(pending, OTHER, proposes, 'on')).toEqual({ acts: [] });
    expect(termsActs(pending, OTHER, holder('share_product.approve'), 'on').acts).toEqual([]);
  });

  it('is closed once decided', () => {
    expect(termsActs(terms(), OTHER, EVERYTHING, 'on')).toEqual({ acts: [] });
  });
});

describe('withoutComparison', () => {
  it('takes approval away and says why, while the approved terms cannot be read', () => {
    const { acts, note } = withoutComparison(termsActs(pending, OTHER, EVERYTHING, 'on'));
    expect(acts).toEqual(['reject']);
    expect(note).toMatch(/can't be approved yet/);
    // Self-approval too, whose own note would no longer be true.
    expect(withoutComparison(termsActs(pending, PROPOSER, EVERYTHING, 'off'))).toEqual({
      acts: ['withdraw'],
      note,
    });
  });

  it('changes nothing for somebody who could not approve anyway', () => {
    const decision = termsActs(pending, PROPOSER, EVERYTHING, 'on');
    expect(withoutComparison(decision)).toEqual(decision);
  });
});
