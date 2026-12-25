import { describe, expect, it } from 'vitest';
import { membersLanding } from './members-landing';

const holder = (...codes: string[]) => ({
  permissions: codes,
  tenantPermissions: codes,
  branchPermissions: {},
});

describe('membersLanding', () => {
  it('is the Register for anyone who may view a member, at any branch', () => {
    expect(membersLanding(holder('member.view', 'data_subject_request.view'))).toBe('/members');
    expect(
      membersLanding({ ...holder(), branchPermissions: { 'member.view': ['branch-1'] } }),
    ).toBe('/members');
  });

  it('is Employers for a reader of employers but not of members', () => {
    expect(membersLanding(holder('employer.view', 'data_subject_request.view'))).toBe(
      '/members/employers',
    );
  });

  it('is Data requests for an officer who may read only those', () => {
    expect(membersLanding(holder('data_subject_request.view'))).toBe('/members/data-requests');
  });
});
