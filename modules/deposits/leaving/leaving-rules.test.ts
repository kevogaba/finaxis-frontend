import { describe, expect, it } from 'vitest';
import { offsetActs, parseLeavingQuery, payAgain, settleLinks } from './leaving-rules';

const BRANCH = 'b1000000-0000-4000-8000-000000000001';
const OTHER = 'b1000000-0000-4000-8000-000000000002';
const JANE = 'a1000000-0000-4000-8000-000000000001';
const JOHN = 'a1000000-0000-4000-8000-000000000002';
const MEMBER = '1e000000-0000-4000-8000-000000000001';
const holder = (...codes: string[]) => ({ permissions: codes, tenantPermissions: codes });
const BOTH = holder('savings.view', 'bosa_deposit.view', 'member.view');

describe('parseLeavingQuery', () => {
  const parse = (search: string, who = BOTH) => parseLeavingQuery(new URLSearchParams(search), who);
  it('always reads one family, one the reader may see', () => {
    expect(parse('')?.family).toBe('savings');
    expect(parse('family=member-deposits')?.family).toBe('bosa');
    expect(parse('family=savings', holder('bosa_deposit.view'))?.family).toBe('bosa');
    expect(parse('', holder('member.view'))).toBeNull();
  });
  it('knows the status of the list it is for', () => {
    expect(parse('status=OWED')).toMatchObject({ refundStatus: 'OWED', offsetStatus: undefined });
    expect(parse('status=PENDING')).toMatchObject({ offsetStatus: 'PENDING' });
  });
});

describe('payAgain', () => {
  const owed = { status: 'OWED', branchId: BRANCH } as const;
  const may = holder('savings.view', 'savings.approve', 'member.view');
  it('needs the approver of the family, and its branch selected', () => {
    expect(payAgain('savings', owed, may, BRANCH)).toBe('now');
    expect(payAgain('savings', owed, may, OTHER)).toBe('other-branch');
    expect(payAgain('savings', owed, may, null)).toBe('other-branch');
    expect(payAgain('bosa', owed, may, BRANCH)).toBeNull();
    expect(payAgain('savings', owed, BOTH, BRANCH)).toBeNull();
  });
  it('is only for money that is owed', () => {
    expect(payAgain('savings', { ...owed, status: 'SENT' }, may, BRANCH)).toBeNull();
  });
});

describe('offsetActs', () => {
  const offset = { status: 'PENDING', askedBy: JOHN, branchId: BRANCH } as const;
  const may = holder('bosa_deposit.view', 'bosa_deposit.offset', 'member.view');
  const ON = { allowed: true, secondPerson: 'on' } as const;
  const acts = (over: object = {}, who = may) =>
    offsetActs('bosa', { ...offset, ...over }, who, JANE, ON).acts;
  it('decides what others asked and takes back one’s own', () => {
    expect(acts()).toEqual(['approve', 'reject']);
    expect(acts({ askedBy: JANE })).toEqual(['withdraw']);
    expect(acts({ status: 'APPROVED' })).toEqual([]);
  });
  it('leaves Approve out, with the reason, where the loan refuses it', () => {
    const refused = { allowed: false, refused: 'Select Westlands.', secondPerson: 'on' } as const;
    expect(offsetActs('bosa', offset, may, JANE, refused)).toMatchObject({
      ...{ acts: ['reject'], note: 'Select Westlands.' },
    });
    // Somebody who may decide nothing is told nothing.
    expect(offsetActs('bosa', offset, BOTH, JANE, refused)).toEqual({ acts: [] });
  });
  it('lets somebody at the branch of the loan approve, when the account is in another', () => {
    // Head Office is selected, where the session holds nothing for deposits.
    const elsewhere = { permissions: ['loan.view', 'loan.offset'], tenantPermissions: [] };
    expect(acts({}, elsewhere)).toEqual(['approve']);
    expect(acts({ askedBy: JANE }, elsewhere)).toEqual([]);
  });
  it('lets who asked approve once the switch is off', () => {
    const off = { allowed: true, secondPerson: 'off' } as const;
    const own = offsetActs('bosa', { ...offset, askedBy: JANE }, may, JANE, off);
    expect(own.acts).toContain('approve');
  });
});

describe('settleLinks', () => {
  const exit = (...reasons: string[]) => ({
    memberId: MEMBER,
    clearance: [{ product: 'deposits', reasons }],
  });
  const labels = (reasons: string[], who = BOTH) =>
    settleLinks(exit(...reasons), who).map(({ label }) => label);
  it('leads to where each thing is settled', () => {
    expect(labels(['deposit_account_frozen'])).toEqual(['Open the member’s deposits']);
    expect(labels(['deposit_offset_pending', 'deposit_interest_rate_missing'])).toEqual([
      'Open the member’s deposits',
      'Open the loan offsets',
      'Open the rates for people who leave',
    ]);
    expect(labels(['deposit_interest_rate_missing'], holder('savings.view'))).toHaveLength(1);
    const atOneBranch = {
      ...holder('member.view'),
      branchPermissions: { 'bosa_deposit.view': [BRANCH] },
    };
    expect(labels(['deposit_interest_rate_missing'], atOneBranch)).toEqual([
      'Open the member’s deposits',
    ]);
  });
  it('has nothing to say for shares alone, or to who can’t open deposits', () => {
    expect(
      settleLinks(
        {
          memberId: MEMBER,
          clearance: [{ product: 'shares', reasons: ['shares_not_transferred'] }],
        },
        BOTH,
      ),
    ).toEqual([]);
    expect(labels(['deposit_account_frozen'], holder('member.view'))).toEqual([]);
  });
});
