import { describe, expect, it } from 'vitest';
import { kycReviewPageSchema, queuedReviewPageSchema, standingSchema } from './kyc-contract';

const ID = '1ec00000-0000-4000-8000-000000000001';
const MEMBER = '1e000000-0000-4000-8000-000000000001';
const USER = '10000000-0000-4000-8000-000000000001';
const page = (item: object) => ({
  items: [item],
  page: {
    number: 0,
    size: 20,
    total_items: 1,
    total_pages: 1,
    has_next: false,
    has_previous: false,
  },
});

describe('the KYC contract', () => {
  it('reads one member’s reviews', () => {
    const read = kycReviewPageSchema.parse(
      page({
        id: ID,
        member_id: MEMBER,
        due_on: '31-08-2026',
        status: 'DUE',
        completed_on: null,
        outcome: null,
        submitted_by: null,
        submitted_at: null,
        decided_by: null,
        decided_at: null,
        return_reason: 'The passport is blurred.',
        row_version: 3,
      }),
    );
    expect(read.items[0]).toEqual({
      id: ID,
      memberId: MEMBER,
      dueOn: '31-08-2026',
      status: 'DUE',
      completedOn: null,
      outcome: null,
      submittedBy: null,
      submittedAt: null,
      decidedBy: null,
      decidedAt: null,
      returnReason: 'The passport is blurred.',
      rowVersion: 3,
    });
  });

  it('reads the queue, with whose review it is', () => {
    const read = queuedReviewPageSchema.parse(
      page({
        id: ID,
        member_id: MEMBER,
        member_number: 'M-1',
        display_name: 'Achieng Sample',
        due_on: '31-08-2026',
        overdue: true,
        status: 'PENDING_APPROVAL',
        submitted_by: USER,
        submitted_at: '2026-07-01T08:00:00Z',
        row_version: 1,
      }),
    );
    expect(read.items[0]).toMatchObject({
      memberNumber: 'M-1',
      displayName: 'Achieng Sample',
      overdue: true,
      submittedBy: USER,
    });
  });

  it('reads a standing, whose signing rule only an entity has', () => {
    const standing = {
      member_id: MEMBER,
      status: 'ACTIVE',
      kyc_current: true,
      kyc_due_on: null,
      restrictions: [],
      mandate: null,
    };
    expect(standingSchema.parse(standing)).toEqual({
      status: 'ACTIVE',
      kycCurrent: true,
      kycDueOn: null,
      restrictions: [],
      mandate: null,
    });
    expect(
      standingSchema.parse({
        ...standing,
        mandate: {
          mandate_rule: 'ANY_TWO',
          required_signatories: 2,
          counted_signatories: 1,
          mandate_satisfied: false,
        },
      }).mandate,
    ).toEqual({ rule: 'ANY_TWO', required: 2, counted: 1, satisfied: false });
  });
});
