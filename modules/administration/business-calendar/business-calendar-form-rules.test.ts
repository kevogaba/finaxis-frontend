import { describe, expect, it } from 'vitest';
import {
  closureProposalSchema,
  closureFormSchema,
  closureReasonSchema,
  INSTITUTION_SCOPE,
  proposalBody,
} from './business-calendar-form-rules';

const KEY = '0195f2a0-1111-7000-8000-0000000000aa';
const WEST = '22222222-2222-4222-8222-222222222222';
const valid = {
  scope: INSTITUTION_SCOPE,
  closureDate: '2026-12-01',
  reason: 'Year-end systems freeze',
};

describe('closureFormSchema', () => {
  it('accepts a whole-institution or branch proposal with an ISO date and a reason', () => {
    expect(closureFormSchema.safeParse(valid).success).toBe(true);
    expect(closureFormSchema.safeParse({ ...valid, scope: WEST }).success).toBe(true);
  });

  it('refuses an unchosen scope, an unreal date and a blank reason', () => {
    const scope = closureFormSchema.safeParse({ ...valid, scope: '' });
    expect(scope.success).toBe(false);
    const date = closureFormSchema.safeParse({ ...valid, closureDate: '2026-02-31' });
    expect(date.success).toBe(false);
    const reason = closureFormSchema.safeParse({ ...valid, reason: '   ' });
    expect(reason.success).toBe(false);
  });

  it('refuses a reason over 500 code points, counting an emoji once', () => {
    expect(closureFormSchema.safeParse({ ...valid, reason: '😀'.repeat(500) }).success).toBe(true);
    expect(closureFormSchema.safeParse({ ...valid, reason: '😀'.repeat(501) }).success).toBe(false);
  });
});

describe('proposalBody', () => {
  it('omits branch_id for the whole institution, and sends dates as dd-MM-yyyy', () => {
    const parsed = closureProposalSchema.parse({ ...valid, idempotencyKey: KEY });
    expect(proposalBody(parsed)).toEqual({
      closure_date: '01-12-2026',
      reason: 'Year-end systems freeze',
    });
  });

  it('names the branch for a branch closure', () => {
    const parsed = closureProposalSchema.parse({ ...valid, scope: WEST, idempotencyKey: KEY });
    expect(proposalBody(parsed)).toEqual({
      branch_id: WEST,
      closure_date: '01-12-2026',
      reason: 'Year-end systems freeze',
    });
  });
});

describe('closureReasonSchema', () => {
  it('accepts 1 to 500 code points, so a supplementary character is one, not two', () => {
    expect(closureReasonSchema.safeParse('a').success).toBe(true);
    expect(closureReasonSchema.safeParse('😀'.repeat(500)).success).toBe(true);
    expect(closureReasonSchema.safeParse('😀'.repeat(501)).success).toBe(false);
  });

  it('refuses a blank reason and trims the rest', () => {
    expect(closureReasonSchema.safeParse(' \t ').success).toBe(false);
    expect(closureReasonSchema.parse('  Freeze  ')).toBe('Freeze');
  });
});
