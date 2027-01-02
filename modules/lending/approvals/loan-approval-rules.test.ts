import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import {
  decidableLoanBranches,
  decidableLoanKinds,
  describeLoanApproval,
} from './loan-approval-rules';

const RECORD = '64900000-0000-4000-8000-000000000001';
const PARENT = '64900000-0000-4000-8000-000000000002';
const NAKURU = '22222222-2222-4222-8222-222222222222';

describe('what the reader may decide', () => {
  it('is waivers at a branch, and the set-up only for who decides it everywhere', () => {
    const codes = [
      ...['loan_waiver.approve', 'loan.view', 'loan_insider.approve', 'loan_insider.view'],
      'member.view',
    ];
    const atBranch: PermissionHolder = {
      permissions: [],
      tenantPermissions: [],
      branchPermissions: Object.fromEntries(codes.map((code) => [code, [NAKURU]])),
    };
    expect(decidableLoanKinds(atBranch)).toEqual(['WAIVER']);
    expect(decidableLoanBranches(atBranch)).toEqual([NAKURU]);
    const everywhere = { permissions: codes, tenantPermissions: codes, branchPermissions: {} };
    expect(decidableLoanKinds(everywhere)).toEqual(['WAIVER', 'INSIDER', 'INSIDER_END']);
    expect(decidableLoanBranches(everywhere)).toBe('all');
  });
});

describe('describeLoanApproval', () => {
  const row = { recordId: RECORD, parentId: PARENT, kind: null };

  it('says which part of the loan is waived', () => {
    expect(describeLoanApproval({ ...row, type: 'WAIVER', kind: 'PENALTY_WAIVER' })).toEqual({
      kind: 'Waiver: penalties',
      href: `/loans/waivers/${RECORD}`,
    });
    expect(describeLoanApproval({ ...row, type: 'WAIVER', kind: 'LATER' }).kind).toBe('Waiver');
  });

  it('opens each page where something is decided', () => {
    const href = (type: string) => describeLoanApproval({ ...row, type }).href;
    expect(href('PRODUCT_TERMS')).toBe(`/loans/products/${PARENT}/rules/${RECORD}`);
    expect(href('APPROVAL_POLICY')).toBe(`/loans/approval-rules/${RECORD}`);
    expect(href('INSIDER')).toBe(`/loans/insiders/${RECORD}`);
    expect(href('INSIDER_END')).toBe(`/loans/insiders/${RECORD}`);
    expect(href('CORE_CAPITAL')).toBe(`/loans/core-capital/${RECORD}`);
    expect(href('SOMETHING_NEW')).toBeNull();
  });
});
