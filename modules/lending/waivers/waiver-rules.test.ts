import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import type { Loan } from '../loans/loan-contract';
import type { Waiver } from './waiver-contract';
import { effectItems, isTooMuch, owedOf, waivableKinds, waiverActs } from './waiver-rules';

const NAKURU = '22222222-2222-4222-8222-222222222222';
const loan = (owed: Partial<Loan['owed']>): Loan =>
  ({
    currencyCode: 'KES',
    owed: { principal: '40000.00', interest: '0.00', fees: '0.00', penalty: '0.00', ...owed },
  }) as Loan;
const waiver = (more: Partial<Waiver> = {}): Waiver =>
  ({
    ...{ kind: 'PENALTY_WAIVER', amount: '400.00', currencyCode: 'KES', branchId: NAKURU },
    ...{ status: 'PENDING', proposedBy: 'maker', ...more },
  }) as Waiver;
const holding = (...codes: string[]): PermissionHolder => ({
  permissions: codes,
  tenantPermissions: codes,
  branchPermissions: {},
});
const plain = (text: unknown) => String(text).replaceAll('\u00a0', ' ');

describe('what can be waived', () => {
  it('is whole cents, rounded down', () => {
    expect(owedOf('INTEREST_WAIVER', loan({ interest: '12.349999' }))).toBe('12.34');
    expect(owedOf('INTEREST_WAIVER', loan({ interest: '12' }))).toBe('12.00');
  });

  it('leaves out what is not owed and what waits already', () => {
    const owing = loan({ interest: '0.009', fees: '5.00', penalty: '520.00' });
    expect(waivableKinds(owing, [])).toEqual(['PENALTY_WAIVER', 'FEE_WAIVER']);
    expect(waivableKinds(owing, ['PENALTY_WAIVER'])).toEqual(['FEE_WAIVER']);
  });
});

describe('what an approver reads', () => {
  it('is what is owed, what goes and what stays', () => {
    const values = effectItems(waiver(), loan({ penalty: '520.00' })).map(({ value }) =>
      plain(value),
    );
    expect(values).toEqual(['KES 520.00', 'KES 400.00', 'KES 120.00']);
  });

  it('never goes below nothing once less is owed', () => {
    const paid = loan({ penalty: '100.00' });
    expect(isTooMuch(waiver(), paid)).toBe(true);
    expect(effectItems(waiver(), paid)[2]?.value).toBe('—');
  });
});

describe('who does what with a waiver', () => {
  const CODES = ['loan_waiver.approve', 'loan_waiver.request', 'loan.view'];
  const here = { selectedBranchId: NAKURU, branchName: 'Nakuru' };
  const acts = (caller: string, where = here, holder = holding(...CODES)) =>
    waiverActs(waiver(), caller, holder, 'on', where);

  it('lets a second person decide', () => {
    expect(acts('checker').acts).toEqual(['approve', 'reject']);
    expect(acts('maker').acts).toEqual(['withdraw']);
    expect(acts('checker', here, holding('loan.view')).acts).toEqual([]);
  });

  it('asks for the branch of the loan before it is approved, and only for that', () => {
    const elsewhere = { selectedBranchId: null as unknown as string, branchName: 'Nakuru' };
    expect(acts('checker', elsewhere)).toEqual({
      acts: ['reject'],
      note: 'To approve it, select Nakuru at the top of the page.',
    });
  });

  it('is over once it is decided', () => {
    expect(
      waiverActs(waiver({ status: 'APPROVED' }), 'checker', holding(...CODES), 'on', here),
    ).toEqual({ acts: [] });
  });
});
