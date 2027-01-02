import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import {
  depositItems,
  describeBreach,
  formatFee,
  loanItems,
  memberTypeNames,
  openBylawDecisions,
  paymentItems,
  plural,
  shareItems,
  type BylawDecisionInput,
} from './bylaw-rules';

const CALLER = '0b000000-0000-4000-8000-0000000000aa';
const OTHER = '0b000000-0000-4000-8000-0000000000bb';

function holder(tenantPermissions: string[], permissions = tenantPermissions): PermissionHolder {
  return { permissions, tenantPermissions };
}

const approver = holder(['bylaw.view', 'bylaw.approve']);
const proposer = holder(['bylaw.view', 'bylaw.propose']);
const NOTE = 'You proposed these by-laws, so someone else must decide them.';

function pending(overrides: Partial<BylawDecisionInput> = {}): BylawDecisionInput {
  return {
    status: 'PENDING',
    proposedBy: OTHER,
    callerId: CALLER,
    beyondLaw: false,
    holder: approver,
    ...overrides,
  };
}

describe('by-law decisions', () => {
  it('opens approve and reject to a second person who may approve', () => {
    expect(openBylawDecisions(pending())).toEqual({
      decisions: ['approve', 'reject'],
      note: null,
    });
  });

  it('leaves out the approval of a version that goes beyond the law', () => {
    expect(openBylawDecisions(pending({ beyondLaw: true })).decisions).toEqual(['reject']);
  });

  it('opens nothing once a version is no longer pending', () => {
    for (const status of ['APPROVED', 'REJECTED', 'WITHDRAWN', 'SUPERSEDED'] as const) {
      expect(openBylawDecisions(pending({ status }))).toEqual({ decisions: [], note: null });
    }
  });

  it('opens nothing to a holder of the propose code who did not propose it', () => {
    expect(openBylawDecisions(pending({ holder: proposer }))).toEqual({
      decisions: [],
      note: null,
    });
  });

  it('leaves the proposer the withdrawal only, and says why', () => {
    expect(openBylawDecisions(pending({ proposedBy: CALLER, holder: proposer }))).toEqual({
      decisions: ['withdraw'],
      note: NOTE,
    });
    expect(openBylawDecisions(pending({ proposedBy: CALLER }))).toEqual({
      decisions: [],
      note: NOTE,
    });
  });

  it('opens the decision to the proposer once the society turned the second person off', () => {
    const own = { proposedBy: CALLER, secondPerson: 'off' } as const;
    const holdsBoth = holder(['bylaw.view', 'bylaw.approve', 'bylaw.propose']);
    expect(openBylawDecisions(pending({ ...own, holder: holdsBoth }))).toEqual({
      decisions: ['approve', 'reject', 'withdraw'],
      note: null,
    });
    expect(
      openBylawDecisions(pending({ ...own, holder: holdsBoth, beyondLaw: true })).decisions,
    ).toEqual(['reject', 'withdraw']);
    expect(openBylawDecisions(pending({ ...own, holder: proposer }))).toEqual({
      decisions: ['withdraw'],
      note: NOTE,
    });
  });

  it('counts a code only when it is held for the whole institution', () => {
    expect(
      openBylawDecisions(pending({ holder: holder([], ['bylaw.approve']) })).decisions,
    ).toEqual([]);
  });
});

describe('by-law values', () => {
  it('writes a fee in its currency, with the minor units', () => {
    expect(formatFee({ amount: '500', currency: 'KES' })).toMatch(/^KES\s500\.00$/);
    expect(formatFee({ amount: '0', currency: 'UGX' })).toMatch(/^UGX\s0$/);
  });

  it('counts a unit in the singular and the plural', () => {
    expect(plural(1, 'day')).toBe('1 day');
    expect(plural(0, 'day')).toBe('0 days');
    expect(plural(12, 'month')).toBe('12 months');
  });

  const none = {
    entranceFee: { amount: '500', currency: 'KES' },
    exitNoticeDays: 60,
    dormancyMonths: 12,
    allowedMemberTypes: ['INDIVIDUAL' as const],
    minimumShareCapital: null,
    shareBuildupMonths: null,
    dividendBasis: null,
    dividendEligibility: null,
    dividendDeductsShareArrears: null,
    dividendDefaultPayoutRoute: null,
    paymentAllocationPriority: null,
    excessMoneyRoute: null,
    chequeBounceFee: null,
    minimumMonthlyDeposit: null,
    depositInterestBasis: null,
    depositInterestSource: null,
    depositInterestRoute: null,
    withdrawalNoticeAbove: null,
    withdrawalNoticeDays: null,
    loanDepositMultiple: null,
    loanMinimumNetPayPercent: null,
    loanMinimumMembershipMonths: null,
    loanMinimumShareCapital: null,
  };

  it('says what holds for deposits and savings, stated or not', () => {
    expect(depositItems(none).map((item) => item.value)).toEqual([
      'Not stated (none)',
      'Not stated',
      "Not stated (the year's costs)",
      'Not stated (added to their deposits)',
      'Not stated (none)',
    ]);
    const stated = depositItems({
      ...none,
      minimumMonthlyDeposit: { amount: '2000', currency: 'KES' },
      depositInterestBasis: 'WEIGHTED_AVERAGE',
      depositInterestSource: 'SURPLUS',
      depositInterestRoute: 'CASH',
      withdrawalNoticeAbove: { amount: '200000', currency: 'KES' },
      withdrawalNoticeDays: 7,
    }).map((item) => item.value.replace(/\s/g, ' '));
    expect(stated).toEqual([
      'KES 2,000.00',
      'The average balance over the year',
      'The surplus, once members decide how to share it',
      'Cash',
      '7 days, above KES 200,000.00',
    ]);
  });

  it('says what holds for every loan, stated or not', () => {
    const open = 'Not stated (each product decides)';
    expect(loanItems(none).map((item) => item.value)).toEqual([open, open, open, open]);
    const stated = loanItems({
      ...none,
      loanDepositMultiple: '3',
      loanMinimumNetPayPercent: '33.33',
      loanMinimumMembershipMonths: 1,
      loanMinimumShareCapital: { amount: '20000', currency: 'KES' },
    }).map((item) => item.value.replace(/\s/g, ' '));
    expect(stated).toEqual(['3 times', '33.33%', '1 month', 'KES 20,000.00']);
  });

  it('says how payments are used, and what the platform does when nobody stated it', () => {
    expect(paymentItems(none).map((item) => item.value)).toEqual([
      'Not stated (fees, loans, shares, savings and deposits)',
      'Not stated (held for the member)',
      'Not stated (none)',
    ]);
    const stated = paymentItems({
      ...none,
      paymentAllocationPriority: ['LOAN', 'FEE', 'SHARES', 'DEPOSIT'],
      excessMoneyRoute: 'SAVINGS',
      chequeBounceFee: { amount: '500', currency: 'KES' },
    }).map((item) => item.value);
    expect(stated.slice(0, 2)).toEqual([
      'Loans, Fees, Shares, Savings and deposits',
      "The member's savings",
    ]);
    expect(stated[2]).toMatch(/^KES\s500\.00$/);
  });

  it('says what the platform does without a by-law nobody stated', () => {
    expect(shareItems(none).map((item) => item.value)).toEqual([
      'Not stated',
      'Not stated',
      'Not stated',
      'Not stated',
      'Not stated (no)',
      'Not stated (kept until the member asks)',
    ]);
    const zero = shareItems({
      ...none,
      minimumShareCapital: { amount: '0', currency: 'KES' },
      shareBuildupMonths: 0,
      dividendDeductsShareArrears: false,
    }).map((item) => item.value);
    expect(zero[0]).toMatch(/^KES\s0\.00$/);
    expect(zero[1]).toBe('0 months');
    expect(zero[4]).toBe('No');
  });

  it('says how a value goes beyond the law', () => {
    expect(
      describeBreach({
        parameter: 'dormancy_months',
        stated: 6,
        legalLimit: 12,
        limitKind: 'MINIMUM',
      }),
    ).toBe('Dormant after: 6 months. The law allows at least 12 months.');
    expect(
      describeBreach({
        parameter: 'share_buildup_months',
        stated: 12,
        legalLimit: 6,
        limitKind: 'MAXIMUM',
      }),
    ).toBe('Share buildup months: 12. The law allows at most 6.');
  });

  it('names the member types', () => {
    expect(memberTypeNames(['INDIVIDUAL', 'JOINT', 'GROUP', 'CORPORATE'])).toBe(
      'Individual, Joint, Group, Corporate',
    );
  });
});
