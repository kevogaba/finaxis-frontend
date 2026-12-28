import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import type { UpkeepReadiness } from '../applications/readiness-contract';
import type { KycReview } from './kyc-contract';
import {
  kycActs,
  kycNote,
  outcomeLabel,
  reviewBlock,
  guarantorText,
  standingLimits,
  signingText,
} from './kyc-rules';

const HOME = 'b-1';
const ME = 'u-1';
const JANE = 'u-2';

const holder = (codes: string[], over: Partial<PermissionHolder> = {}): PermissionHolder => ({
  permissions: ['member.view', ...codes],
  tenantPermissions: ['member.view', ...codes],
  branchPermissions: {},
  ...over,
});
const both = holder(['member.capture', 'member_change.approve']);
const review = (over: Partial<KycReview> = {}) => ({ status: 'DUE', submittedBy: null, ...over });
const sent = (by: string) => review({ status: 'PENDING_APPROVAL', submittedBy: by });
const member = (over = {}) => ({
  status: 'ACTIVE',
  homeBranchId: HOME,
  pendingChangeId: null,
  ...over,
});

describe('kycActs', () => {
  it('lets one person submit a review and another decide on it', () => {
    expect(kycActs(review(), member(), ME, both)).toEqual(['submit']);
    expect(kycActs(sent(JANE), member(), ME, both)).toEqual(['approve', 'return']);
    expect(kycActs(sent(ME), member(), ME, both)).toEqual(['withdraw']);
  });

  it('lets who submitted it decide too once the society turned the second person off', () => {
    expect(kycActs(sent(ME), member(), ME, both, 'off')).toEqual(['approve', 'return', 'withdraw']);
    expect(kycNote(sent(ME), member(), ME, both, 'off')).toBeUndefined();
    expect(kycActs(sent(ME), member(), ME, holder(['member.capture']), 'off')).toEqual([
      'withdraw',
    ]);
    // Who may decide and no longer captures still decides.
    expect(kycActs(sent(ME), member(), ME, holder(['member_change.approve']), 'off')).toEqual([
      'approve',
      'return',
    ]);
  });

  it('gives nobody else anything', () => {
    expect(kycActs(review(), member(), ME, holder(['member_change.approve']))).toEqual([]);
    expect(kycActs(sent(JANE), member(), ME, holder(['member.capture']))).toEqual([]);
    expect(kycActs(review(), member(), undefined, both)).toEqual([]);
    expect(kycActs(review({ status: 'COMPLETED' }), member(), ME, both)).toEqual([]);
    expect(kycActs(review({ status: 'CANCELLED' }), member(), ME, both)).toEqual([]);
  });

  it('leaves out what the platform would refuse: a member who is leaving, or with a change waiting', () => {
    for (const status of ['DORMANT', 'SUSPENDED']) {
      expect(kycActs(review(), member({ status }), ME, both)).toEqual(['submit']);
    }
    expect(kycActs(review(), member({ status: 'EXITING' }), ME, both)).toEqual([]);
    expect(kycActs(sent(JANE), member({ status: 'EXITING' }), ME, both)).toEqual(['return']);
    expect(kycActs(review(), member({ pendingChangeId: 'c-1' }), ME, both)).toEqual([]);
    expect(kycActs(sent(JANE), member({ pendingChangeId: 'c-1' }), ME, both)).toEqual(['return']);
  });

  it('needs the member’s branch chosen by who holds the code there alone', () => {
    const elsewhere = holder([], { branchPermissions: { 'member.capture': [HOME] } });
    expect(kycActs(review(), member(), ME, elsewhere)).toEqual([]);
    expect(kycNote(review(), member(), ME, elsewhere)).toMatch(/choose the member’s branch/);
    expect(
      kycActs(review(), member(), ME, {
        ...elsewhere,
        permissions: ['member.view', 'member.capture'],
      }),
    ).toEqual(['submit']);
  });
});

describe('what a review still needs', () => {
  const lacks = (blockedBy: string[], requirements: UpkeepReadiness['requirements'] = []) => ({
    requirements,
    blockedBy,
  });
  const photo = { code: 'member.document_required', section: 'DOCUMENTS', item: 'PHOTO' } as const;

  it('keeps it from being submitted and approved, and nothing else', () => {
    const missing = lacks([], [photo]);
    expect(kycActs(review(), member(), ME, both, 'on', missing)).toEqual([]);
    expect(kycActs(sent(JANE), member(), ME, both, 'on', missing)).toEqual(['return']);
    expect(kycActs(sent(ME), member(), ME, both, 'on', missing)).toEqual(['withdraw']);
    expect(reviewBlock(missing, 'submit')).toBe('Needs a photo.');
  });

  it('stops only the approval for a number that isn’t verified', () => {
    const unverified = lacks(['member.identifier_not_verified']);
    expect(kycActs(review(), member(), ME, both, 'on', unverified)).toEqual(['submit']);
    expect(kycActs(sent(JANE), member(), ME, both, 'on', unverified)).toEqual(['return']);
  });
});

describe('kycNote', () => {
  it('says what somebody who could act has to wait for', () => {
    expect(kycNote(sent(ME), member(), ME, both)).toBe(
      'You submitted this review, so somebody else has to approve it.',
    );
    expect(kycNote(review(), member({ pendingChangeId: 'c-1' }), ME, both)).toBe(
      'A change to this member is waiting for a second person. The review goes on once it is decided. See it under Changes.',
    );
    expect(kycNote(review(), member(), ME, both)).toBeUndefined();
    expect(kycNote(review(), member({ pendingChangeId: 'c-1' }), ME, holder([]))).toBeUndefined();
    expect(kycNote(review({ status: 'COMPLETED' }), member(), ME, both)).toBeUndefined();
  });
});

describe('standingLimits', () => {
  it('says each reason once, the plain one only when nothing says more', () => {
    expect(standingLimits([])).toEqual([]);
    expect(standingLimits(['SHARE_BUILDUP_OVERDUE'])).toEqual([
      'They have paid less for their shares than is due by now.',
    ]);
    expect(standingLimits(['NOT_ACTIVE', 'SUSPENDED', 'KYC_EXPIRED'])).toEqual([
      'The member is suspended.',
      'Their KYC is out of date: a review is overdue, or an identity number or document has expired.',
    ]);
    expect(standingLimits(['NOT_ACTIVE'])).toEqual(['The member is not active.']);
    expect(standingLimits(['SIGNATORIES_INSUFFICIENT'])).toEqual([
      'Too few of the signatories can sign now.',
    ]);
    expect(standingLimits(['SOMETHING_NEW'])).toEqual(['Something new.']);
  });
});

it('signingText counts who can sign against who has to', () => {
  const mandate = { rule: 'ANY_TWO', required: 2, counted: 1, satisfied: false };
  expect(signingText(mandate)).toBe('1 can sign, 2 needed');
  expect(signingText({ ...mandate, rule: null, required: null })).toBe('No signing rule');
});

it('outcomeLabel says what a review found', () => {
  expect(outcomeLabel('CONFIRMED')).toBe('Nothing had changed');
  expect(outcomeLabel('UPDATED')).toBe('Details changed since the last review');
  expect(outcomeLabel(null)).toBe('—');
});

describe('whether a member can guarantee a loan', () => {
  it('is yes, or no with what the limits don’t already say', () => {
    expect(guarantorText({ eligible: true, reasons: [] }, [])).toBe('Yes');
    expect(
      guarantorText({ eligible: false, reasons: ['NOT_ACTIVE', 'SUSPENDED'] }, [
        'NOT_ACTIVE',
        'SUSPENDED',
      ]),
    ).toBe('No, because of the limits above.');
    expect(guarantorText({ eligible: false, reasons: ['NOT_INDIVIDUAL'] }, [])).toBe(
      'No. Only a person can guarantee a loan.',
    );
    // A product's own reason, which the platform can add at any time.
    expect(guarantorText({ eligible: false, reasons: ['LOAN_IN_ARREARS'] }, [])).toBe(
      'No. Loan in arrears.',
    );
  });
});
