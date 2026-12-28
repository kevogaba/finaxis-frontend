import { describe, expect, it } from 'vitest';
import { memberSummarySchema } from './member-contract';

const WIRE = {
  id: '1e000000-0000-4000-8000-000000000001',
  member_number: 'GF-000001',
  member_type: 'INDIVIDUAL',
  status: 'ACTIVE',
  home_branch_id: '20000000-0000-4000-8000-000000000001',
  home_branch_code: 'HO',
  home_branch_name: 'Head Office',
  submitted_at: null,
  created_at: '2026-01-12T08:30:00Z',
  display_name: 'Achieng Sample',
  row_version: 3,
};

describe('memberSummarySchema', () => {
  it('reads the platform row', () => {
    expect(memberSummarySchema.parse(WIRE)).toEqual({
      id: WIRE.id,
      erasedAt: null,
      memberNumber: 'GF-000001',
      memberType: 'INDIVIDUAL',
      status: 'ACTIVE',
      homeBranchId: WIRE.home_branch_id,
      homeBranchName: 'Head Office',
      createdAt: '2026-01-12T08:30:00Z',
      submittedAt: null,
      displayName: 'Achieng Sample',
      rowVersion: 3,
    });
  });

  it('reads a member with no number yet, and a type the app does not know', () => {
    const row = memberSummarySchema.parse({
      ...WIRE,
      member_number: null,
      member_type: 'TRUST_FUND',
    });
    expect(row.memberNumber).toBeNull();
    expect(row.memberType).toBe('TRUST_FUND');
  });

  it('refuses a row with no home branch', () => {
    const { home_branch_id: _left, ...rest } = WIRE;
    expect(memberSummarySchema.safeParse(rest).success).toBe(false);
  });
});
