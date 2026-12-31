import { describe, expect, it } from 'vitest';
import type { UnclaimedCase } from './unclaimed-contract';
import { caseActs, caseSteps, whatStopsIt } from './unclaimed-rules';

const BRANCH = 'b1000000-0000-4000-8000-000000000001';
const JANE = 'a1000000-0000-4000-8000-000000000001';
const JOHN = 'a1000000-0000-4000-8000-000000000002';

const holder = (...codes: string[]) => ({
  permissions: ['savings.view', 'member.view', ...codes],
  tenantPermissions: ['savings.view', 'member.view', ...codes],
});
const unclaimed = (over: Partial<UnclaimedCase> = {}): UnclaimedCase => ({
  id: '62100000-0000-4000-8000-000000000001',
  accountId: '62200000-0000-4000-8000-000000000001',
  accountNumber: 'S-1',
  memberId: '62300000-0000-4000-8000-000000000001',
  branchId: BRANCH,
  assetClass: 'SAVINGS',
  presumedOn: '14-02-2026',
  destination: 'SOCIETY_RESERVE',
  noticeDays: 60,
  needsMeeting: true,
  status: 'NOTIFIED',
  memberToldOn: '01-06-2026',
  kinToldOn: null,
  noticeEndsOn: '31-07-2026',
  minuteAttached: true,
  proposedBy: null,
  proposedAt: null,
  returnReason: null,
  decidedBy: null,
  decidedAt: null,
  selfApproved: false,
  amount: null,
  externalReference: null,
  ...over,
});
const acts = (
  over: Partial<UnclaimedCase>,
  scene: Partial<Parameters<typeof caseActs>[1]> = {},
): ReturnType<typeof caseActs> =>
  caseActs(unclaimed(over), {
    holder: holder('unclaimed_asset.manage'),
    userId: JANE,
    selectedBranchId: BRANCH,
    secondPerson: 'on',
    branchName: 'Head Office',
    today: '2026-09-04',
    stopped: false,
    returnable: false,
    ...scene,
  });

describe('caseActs', () => {
  it('proposes it once the notice is over and the minute is there', () => {
    expect(acts({}).acts).toEqual(['propose', 'notice', 'minute']);
    expect(acts({}, { today: '2026-07-31' }).acts).not.toContain('propose');
    expect(acts({ minuteAttached: false }).acts).not.toContain('propose');
    expect(acts({ minuteAttached: false, needsMeeting: false }).acts).toEqual([
      'propose',
      'notice',
    ]);
    expect(acts({}, { stopped: true }).acts).not.toContain('propose');
    expect(acts({ status: 'OPEN', noticeEndsOn: null }).acts).toEqual(['notice', 'minute']);
  });

  it('lets a second person approve, in the branch of the account only', () => {
    const approver = { holder: holder('unclaimed_asset.approve') };
    const pending = { status: 'PENDING', proposedBy: JOHN } as const;
    expect(acts(pending, approver).acts).toEqual(['approve', 'reject']);
    const elsewhere = acts(pending, { ...approver, selectedBranchId: null });
    expect(elsewhere.acts).toEqual(['reject']);
    expect(elsewhere.note).toMatch(/^Select Head Office to approve this/);
    expect(acts(pending, { ...approver, stopped: true }).acts).toEqual(['reject']);
    expect(acts({ ...pending, proposedBy: JANE }).acts).toEqual(['withdraw']);
  });

  it('brings an account back while its money is here', () => {
    const teller = { holder: holder('savings.maintain'), returnable: true };
    expect(acts({}, teller).acts).toEqual(['return']);
    expect(acts({ status: 'RESERVED' }, teller).acts).toEqual(['return']);
    expect(acts({ status: 'REMITTED' }, teller).acts).toEqual([]);
    expect(acts({}, { ...teller, returnable: false }).acts).toEqual([]);
    expect(acts({ status: 'REMITTED' }).acts).toEqual(['reclaim']);
    expect(acts({ status: 'RETURNED' }).acts).toEqual([]);
  });
});

describe('whatStopsIt', () => {
  const account = {
    status: 'DORMANT',
    balance: '4300.00',
    availableBalance: '4300.00',
    savings: { lastMemberActivityOn: '14-02-2025' },
  } as unknown as Parameters<typeof whatStopsIt>[1] & object;

  it('names what keeps the money in the account', () => {
    expect(whatStopsIt(unclaimed(), account)).toBeNull();
    expect(whatStopsIt(unclaimed(), { ...account, status: 'FROZEN' })).toMatch(/frozen/);
    expect(whatStopsIt(unclaimed(), { ...account, availableBalance: '300.00' })).toMatch(/held/);
    const used = { ...account, savings: { lastMemberActivityOn: '14-02-2026' } } as typeof account;
    expect(whatStopsIt(unclaimed(), used)).toMatch(/^The member used the account on 14 Feb 2026/);
    expect(whatStopsIt(unclaimed({ status: 'RESERVED' }), used)).toBeNull();
    expect(whatStopsIt(unclaimed(), null)).toMatch(/couldn't be read/);
    expect(whatStopsIt(unclaimed({ status: 'RESERVED' }), null)).toBeNull();
  });
});

describe('caseSteps', () => {
  const done = (over: Partial<UnclaimedCase>, today = '2026-09-04') =>
    caseSteps(unclaimed(over), today)
      .filter((step) => step.done)
      .map(({ id }) => id);

  it('ticks what is done', () => {
    expect(done({ memberToldOn: null, noticeEndsOn: null, minuteAttached: false })).toEqual([]);
    expect(done({}, '2026-07-01')).toEqual(['member', 'minute']);
    expect(done({ amount: '4300.00' })).toEqual(['member', 'days', 'minute', 'approval']);
  });

  it('leaves the minute out where the law asks for none', () => {
    const ids = caseSteps(unclaimed({ needsMeeting: false }), '2026-09-04').map(({ id }) => id);
    expect(ids).toEqual(['member', 'kin', 'days', 'approval']);
  });
});
