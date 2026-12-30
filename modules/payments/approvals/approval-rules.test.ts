import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import { parsePaymentApprovalQuery, paymentApprovalsApiPath } from './approval-query';
import {
  approvalAmount,
  decidableBranches,
  decidableKinds,
  describePaymentApproval,
  waitedFor,
} from './approval-rules';

const RECORD = '5f000000-0000-4000-8000-000000000001';
const PARENT = '5f000000-0000-4000-8000-000000000002';
const MEMBER = '5f000000-0000-4000-8000-000000000003';
const NAKURU = '22222222-2222-4222-8222-222222222222';
const THIKA = '44444444-4444-4444-8444-444444444444';

const wide = (...codes: string[]): PermissionHolder => ({
  permissions: codes,
  tenantPermissions: codes,
  branchPermissions: {},
});
const at = (branchPermissions: Record<string, string[]>): PermissionHolder => ({
  permissions: [],
  tenantPermissions: [],
  branchPermissions,
});

describe('what the reader may decide', () => {
  it('needs the code and the view it goes with', () => {
    expect(decidableKinds(wide('cash_transfer.approve'))).toEqual([]);
    expect(decidableKinds(wide('cash_transfer.approve', 'till.view'))).toEqual([
      'CASH_TRANSFER',
      'TREASURY_TRANSFER',
    ]);
    expect(decidableKinds(wide('payout.approve', 'payout.view'))).toEqual([
      'PAYOUT',
      'PAYOUT_BATCH',
    ]);
  });

  it('is what a branch decides for who holds it at a branch, and only there', () => {
    const holder = at({
      'payout.approve': [NAKURU, THIKA],
      'payout.view': [NAKURU],
      'checkoff.approve': [NAKURU],
      'checkoff.view': [NAKURU],
    });
    expect(decidableKinds(holder)).toEqual(['PAYOUT']);
    expect(decidableBranches(holder)).toEqual([NAKURU]);
    expect(
      decidableKinds(
        at({
          'member_payout_account.approve': [NAKURU],
          'payout.view': [NAKURU],
          'member.view': [NAKURU],
        }),
      ),
    ).toEqual(['MEMBER_PAYOUT_ACCOUNT']);
    expect(decidableBranches(wide('payout.approve', 'payout.view'))).toBe('all');
    expect(decidableBranches(wide())).toEqual([]);
  });
});

describe('a request that waits', () => {
  const waiting = { recordId: RECORD, parentId: PARENT, memberId: MEMBER };
  it.each([
    ['TELLER_APPROVAL', `/payments/teller-approvals/${RECORD}`],
    ['TILL_VARIANCE', `/payments/tills/${PARENT}`],
    ['CASH_TRANSFER', `/payments/cash-transfers/${RECORD}`],
    ['TREASURY_TRANSFER', `/payments/bank-movements/${RECORD}`],
    ['RECEIPT_REVERSAL', `/payments/receipts/${PARENT}`],
    ['SUSPENSE_RESOLUTION', `/payments/unidentified/${PARENT}`],
    ['PAYOUT', `/payments/payouts/${RECORD}`],
    ['PAYOUT_BATCH', `/payments/payment-files/${RECORD}`],
    ['CHECKOFF_REMITTANCE', `/payments/check-off/${PARENT}/files/${RECORD}`],
    ['MEMBER_PAYOUT_ACCOUNT', `/members/${MEMBER}/payout-accounts/${RECORD}`],
    ['SETTLEMENT_ACCOUNT', `/payments/accounts/${RECORD}`],
  ])('of %s is decided on its own page', (type, href) => {
    expect(describePaymentApproval({ type, ...waiting }).href).toBe(href);
  });

  it('of a kind added later is listed without a page', () => {
    expect(describePaymentApproval({ type: 'LOAN', ...waiting })).toEqual({
      kind: 'Other',
      href: null,
    });
  });

  it('says how a till differed, and no amount when there is none', () => {
    const amount = (type: string, value: string | null) =>
      approvalAmount({ type, amount: value, currencyCode: value === null ? null : 'KES' });
    expect(amount('TILL_VARIANCE', '-100.00')).toBe('KES\u00a0100.00 short');
    expect(amount('TILL_VARIANCE', '20.00')).toBe('KES\u00a020.00 over');
    expect(amount('PAYOUT', '1500.00')).toBe('KES\u00a01,500.00');
    expect(amount('SETTLEMENT_ACCOUNT', null)).toBe('');
  });

  it.each([
    ['2026-09-07T09:59:40Z', 'Just now'],
    ['2026-09-07T10:05:00Z', 'Just now'],
    ['2026-09-07T09:59:00Z', '1 minute'],
    ['2026-09-07T09:01:00Z', '59 minutes'],
    ['2026-09-07T08:30:00Z', '1 hour'],
    ['2026-09-06T10:00:00Z', '1 day'],
    ['2026-09-04T09:00:00Z', '3 days'],
  ])('since %s has waited %s', (since, text) => {
    expect(waitedFor(since, new Date('2026-09-07T10:00:00Z'))).toBe(text);
  });
});

describe('the list’s address', () => {
  const query = (search: string) =>
    paymentApprovalsApiPath(parsePaymentApprovalQuery(new URLSearchParams(search), ['PAYOUT']));

  it('asks for what the filters say', () => {
    expect(query(`type=PAYOUT&branch_id=${NAKURU}&own=true&page=2`)).toBe(
      `/api/v1/payment-approvals?type=PAYOUT&branch_id=${NAKURU}&own=true&page=2&size=20`,
    );
  });

  it('drops a kind the reader may not decide and anything else unknown', () => {
    expect(query('type=TILL_VARIANCE&branch_id=head&own=yes')).toBe(
      '/api/v1/payment-approvals?page=0&size=20',
    );
  });
});
