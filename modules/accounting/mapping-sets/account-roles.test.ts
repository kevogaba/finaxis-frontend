import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_ROLES,
  canHoldRole,
  roleLabel,
  toMappableAccount,
  unmappedRoleLabels,
  type AccountRole,
  type AccountRoleCode,
  type MappableAccount,
} from './account-roles';

const roleOf = (code: AccountRoleCode): AccountRole => {
  const found = ACCOUNT_ROLES.find((role) => role.value === code);
  if (!found) throw new Error(code);
  return found;
};

const account = (overrides: Partial<MappableAccount> = {}): MappableAccount => ({
  id: 'a',
  code: '1000',
  name: 'Cash',
  currencyCode: 'KES',
  accountClass: 'ASSET',
  isControlAccount: false,
  designation: null,
  usable: true,
  ...overrides,
});

describe('account roles', () => {
  it("pins the platform's 28 roles, their classes and the control rule, in its order", () => {
    expect(
      ACCOUNT_ROLES.map(
        (role) => `${role.value} ${role.classes.join('/')}${role.control ? ' control' : ''}`,
      ),
    ).toEqual([
      'CASH ASSET',
      'SETTLEMENT ASSET/LIABILITY',
      'PRINCIPAL ASSET control',
      'INTEREST_RECEIVABLE ASSET control',
      'INTEREST_INCOME INCOME',
      'INTEREST_IN_SUSPENSE ASSET/LIABILITY',
      'FEES INCOME',
      'FEES_RECEIVABLE ASSET control',
      'PENALTY_INCOME INCOME',
      'MEMBER_DEPOSITS LIABILITY control',
      'SAVINGS_DEPOSITS LIABILITY control',
      'SHARE_CAPITAL EQUITY/LIABILITY control',
      'INTEREST_EXPENSE EXPENSE',
      'INTEREST_PAYABLE LIABILITY control',
      'TAX_PAYABLE LIABILITY',
      'LOSS_ALLOWANCE ASSET/LIABILITY',
      'IMPAIRMENT_EXPENSE EXPENSE',
      'RECOVERY_INCOME INCOME',
      'CLEARING ASSET/LIABILITY',
      'DIVIDEND_RESERVE EQUITY',
      'DEPOSIT_INTEREST_RESERVE EQUITY',
      'UNCLAIMED_RESERVE EQUITY',
      'MEMBER_PAYABLE LIABILITY control',
      'PAYOUTS_CLEARING ASSET/LIABILITY',
      'CASH_OVER_SHORT INCOME/EXPENSE',
      'TRANSIT ASSET',
      'SUSPENSE LIABILITY control',
      'INSURANCE_PAYABLE LIABILITY',
    ]);
  });

  it('takes an account of an allowed class, and a control account only where the role allows', () => {
    expect(canHoldRole(account(), roleOf('CASH'))).toBe(true);
    expect(canHoldRole(account({ accountClass: 'INCOME' }), roleOf('CASH'))).toBe(false);
    expect(canHoldRole(account({ isControlAccount: true }), roleOf('CASH'))).toBe(false);
    expect(canHoldRole(account({ isControlAccount: true }), roleOf('PRINCIPAL'))).toBe(true);
    expect(canHoldRole(account({ usable: false }), roleOf('CASH'))).toBe(false);
  });

  it('takes a designated account only for the role that asks for its designation', () => {
    const receipts = account({ designation: 'RECEIPTS_CLEARING' });
    expect(canHoldRole(receipts, roleOf('CLEARING'))).toBe(true);
    expect(canHoldRole(account(), roleOf('CLEARING'))).toBe(true);
    expect(canHoldRole(receipts, roleOf('PAYOUTS_CLEARING'))).toBe(false);
    expect(canHoldRole(receipts, roleOf('CASH'))).toBe(false);

    const payouts = account({ designation: 'PAYOUTS_CLEARING' });
    expect(canHoldRole(payouts, roleOf('PAYOUTS_CLEARING'))).toBe(true);
    expect(canHoldRole(account(), roleOf('PAYOUTS_CLEARING'))).toBe(false);
    expect(canHoldRole(payouts, roleOf('CLEARING'))).toBe(false);

    const overShort = { accountClass: 'EXPENSE', designation: 'CASH_OVER_SHORT' };
    expect(canHoldRole(account(overShort), roleOf('CASH_OVER_SHORT'))).toBe(true);
    expect(canHoldRole(account({ accountClass: 'EXPENSE' }), roleOf('CASH_OVER_SHORT'))).toBe(
      false,
    );
  });

  it('counts only an active, postable account as usable, and keeps its designation', () => {
    const gl = {
      id: 'a',
      code: '1',
      name: 'n',
      accountClass: 'ASSET',
      usage: 'POSTABLE',
      status: 'ACTIVE',
      normalBalance: 'DEBIT',
      parentAccountId: null,
      description: null,
      isContraAccount: false,
      manualPostingAllowed: true,
      isControlAccount: false,
      controlSubledgerKind: null,
      currencyCode: 'KES',
      designation: null,
      balanceWatch: null,
      isMonetary: true,
      statusReason: null,
      rowVersion: 0,
      createdBy: null,
      submittedBy: null,
      approvedBy: null,
    };
    expect(toMappableAccount(gl).usable).toBe(true);
    expect(toMappableAccount({ ...gl, status: 'INACTIVE' }).usable).toBe(false);
    expect(toMappableAccount({ ...gl, usage: 'HEADER' }).usable).toBe(false);
    const interBranch = toMappableAccount({ ...gl, designation: 'INTER_BRANCH' });
    expect(interBranch.designation).toBe('INTER_BRANCH');
    expect(canHoldRole(interBranch, roleOf('CASH'))).toBe(false);
  });

  it('names the roles a set leaves out, in order, and an unknown role by its value', () => {
    const all = ACCOUNT_ROLES.map((role) => role.value);
    expect(unmappedRoleLabels(all.filter((r) => r !== 'CLEARING' && r !== 'CASH'))).toEqual([
      'Cash',
      'Clearing',
    ]);
    expect(unmappedRoleLabels(all)).toEqual([]);
    expect(roleLabel('NEW_ROLE')).toBe('Unknown (NEW_ROLE)');
  });
});
