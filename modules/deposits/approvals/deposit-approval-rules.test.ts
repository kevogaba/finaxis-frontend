import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import {
  decidableDepositBranches,
  decidableDepositKinds,
  describeDepositApproval,
} from './deposit-approval-rules';

const RECORD = '5f000000-0000-4000-8000-000000000001';
const PARENT = '5f000000-0000-4000-8000-000000000002';
const NAKURU = '22222222-2222-4222-8222-222222222222';

const at = (...codes: string[]): PermissionHolder => ({
  permissions: [],
  tenantPermissions: [],
  branchPermissions: Object.fromEntries(codes.map((code) => [code, [NAKURU]])),
});

describe('what the reader may decide', () => {
  it('is what they may approve and see, and at a branch only what is decided there', () => {
    const holder = at(
      ...['savings.approve', 'savings.view', 'bosa_deposit.approve'],
      ...['savings_product.approve', 'savings_product.view'],
    );
    expect(decidableDepositKinds(holder)).toEqual(['SAVINGS_ACCOUNT_REQUEST']);
    expect(decidableDepositBranches(holder)).toEqual([NAKURU]);
  });

  it('has the rules of products for who decides them everywhere', () => {
    const codes = ['bosa_product.approve', 'bosa_product.view'];
    const holder = { permissions: codes, tenantPermissions: codes, branchPermissions: {} };
    expect(decidableDepositKinds(holder)).toEqual(['BOSA_PRODUCT_TERMS']);
    expect(decidableDepositBranches(holder)).toBe('all');
  });
});

describe('describeDepositApproval', () => {
  const row = { recordId: RECORD, parentId: PARENT, kind: null };

  it('says what is asked of an account, and opens the request', () => {
    expect(
      describeDepositApproval({ ...row, type: 'BOSA_ACCOUNT_REQUEST', kind: 'PLACE_HOLD' }),
    ).toEqual({ kind: 'Place a legal hold', href: `/deposits/requests/member-deposits/${RECORD}` });
    expect(
      describeDepositApproval({ ...row, type: 'SAVINGS_ACCOUNT_REQUEST', kind: 'SOMETHING_NEW' }),
    ).toEqual({ kind: 'About a savings account', href: `/deposits/requests/savings/${RECORD}` });
  });

  it('opens the rules of a product', () => {
    expect(describeDepositApproval({ ...row, type: 'SAVINGS_PRODUCT_TERMS' })).toEqual({
      kind: 'New rules for savings',
      href: `/deposits/products/savings/${PARENT}/rules/${RECORD}`,
    });
  });

  it('has no page for a kind it does not know', () => {
    expect(describeDepositApproval({ ...row, type: 'LATER' })).toEqual({
      kind: 'Other',
      href: null,
    });
  });
});
