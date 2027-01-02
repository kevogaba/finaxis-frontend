import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import type { DepositAccount } from '@/modules/deposits/accounts/deposit-account-contract';
import type { Loan } from '../loans/loan-contract';
import {
  asksOffsetsAt,
  canPay,
  loanSettleLinks,
  mostFrom,
  offsetApproval,
  offsetLoanText,
  pledgedFor,
  shareGrounds,
} from './offset-rules';

const NAKURU = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';
const LOAN = '64100000-0000-4000-8000-000000000002';
const APPLICATION = '64400000-0000-4000-8000-000000000002';
const ACCOUNT = '60100000-0000-4000-8000-000000000001';
const holding = (...codes: string[]): PermissionHolder => ({
  permissions: codes,
  tenantPermissions: codes,
  branchPermissions: {},
});

it('asks for offsets with the loan’s permission and one of the accounts’', () => {
  expect(asksOffsetsAt(holding('loan.offset', 'loan.view', 'savings.offset'), NAKURU)).toBe(true);
  expect(asksOffsetsAt(holding('loan.offset', 'loan.view', 'share_offset.request'), NAKURU)).toBe(
    true,
  );
  expect(asksOffsetsAt(holding('loan.offset', 'loan.view'), NAKURU)).toBe(false);
  expect(asksOffsetsAt(holding('savings.offset'), NAKURU)).toBe(false);
});

describe('what an account can give', () => {
  const hold = (reference: string, more: object = {}) =>
    ({
      kind: 'LOAN_COLLATERAL',
      status: 'ACTIVE',
      amount: '20000.00',
      reference,
      ...more,
    }) as const;
  const loan = { id: LOAN, applicationId: APPLICATION };

  it('counts what is kept for this loan alone', () => {
    const holds = [
      hold(`${APPLICATION}:${ACCOUNT}`),
      hold(`${APPLICATION}:${ACCOUNT}`, { status: 'RELEASED' }),
      hold(`${OTHER}:${ACCOUNT}`),
      hold('HCCC E214', { kind: 'LEGAL' }),
    ];
    expect(Number(pledgedFor(loan, ACCOUNT, holds))).toBe(20_000);
    const broughtIn = { id: LOAN, applicationId: null };
    expect(Number(pledgedFor(broughtIn, ACCOUNT, [hold(`${LOAN}:${ACCOUNT}`)]))).toBe(20_000);
    expect(Number(pledgedFor(broughtIn, ACCOUNT, holds))).toBe(0);
  });

  it('is nothing from a frozen or empty account, or while a term runs', () => {
    const account = (more: object) =>
      ({ status: 'OPEN', balance: '10.00', savings: null, ...more }) as unknown as DepositAccount;
    expect(canPay(account({}))).toBe(true);
    expect(canPay(account({ status: 'DORMANT' }))).toBe(true);
    expect(canPay(account({ status: 'FROZEN' }))).toBe(false);
    expect(canPay(account({ balance: '0.00' }))).toBe(false);
    expect(canPay(account({ savings: { termRunning: true } }))).toBe(false);
  });

  it('is never more than clears the loan', () => {
    expect(mostFrom('500.00', '300.00')).toBe('300.00');
    expect(mostFrom('200.00', '300.00')).toBe('200.00');
  });
});

it('offers shares once the loan is late or the member may be leaving', () => {
  const late = { status: 'ACTIVE', daysLate: 12 } as const;
  const onTime = { status: 'ACTIVE', daysLate: 0 } as const;
  expect(shareGrounds(onTime, 'ACTIVE')).toEqual([]);
  expect(shareGrounds(late, 'ACTIVE')).toEqual(['DEFAULT_SEIZURE']);
  expect(shareGrounds(onTime, 'EXITING')).toEqual(['EXIT_NETTING']);
  expect(shareGrounds(late, undefined)).toEqual(['DEFAULT_SEIZURE', 'EXIT_NETTING']);
});

describe('offsetApproval', () => {
  const loan = { status: 'ACTIVE', branchId: NAKURU } as const;
  const ALL = ['loan.offset', 'loan.view', 'savings.offset', 'savings.view', 'member.view'];
  const approver = (codes: string[] = ALL, selectedBranchId: string | null = NAKURU) => ({
    ...{ holder: holding(...codes), code: 'savings.offset', accountBranchId: OTHER },
    ...{ selectedBranchId, branchName: 'Nakuru' },
  });

  it('takes both permissions, a running loan and its branch', () => {
    expect(offsetApproval(loan, approver())).toEqual({ allowed: true });
    expect(offsetApproval(loan, approver(ALL, OTHER)).refused).toMatch(/select Nakuru/);
    expect(offsetApproval(loan, approver(ALL, null)).refused).toMatch(/select Nakuru/);
    expect(offsetApproval(loan, approver(ALL.slice(2))).refused).toMatch(/Somebody who may also/);
    expect(offsetApproval({ ...loan, status: 'CLOSED' }, approver()).refused).toMatch(/no longer/);
  });

  it('says so where the loan can’t be opened', () => {
    expect(offsetApproval(null, approver())).toMatchObject({
      ...{ allowed: false, refused: expect.stringMatching(/can’t open/) as string },
    });
  });
});

it('names a loan by its number, or by the start of its id', () => {
  const text = (loan?: Pick<Loan, 'loanNumber'>) => offsetLoanText(LOAN, loan);
  expect(text({ loanNumber: 'L-000002' })).toBe('L-000002');
  expect(text()).toMatch(/^Loan 64100000/);
});

it('leads from an exit to the loans that hold it', () => {
  const exit = {
    memberId: ACCOUNT,
    clearance: [{ product: 'lending', reasons: ['loan_running', 'loan_application_open'] }],
  };
  expect(loanSettleLinks(exit, holding('loan.view')).map(({ label }) => label)).toEqual([
    'Open the member’s loans',
    'Open the applications for loans',
  ]);
  expect(loanSettleLinks(exit, holding('member.view'))).toEqual([]);
  expect(loanSettleLinks({ ...exit, clearance: [] }, holding('loan.view'))).toEqual([]);
});
