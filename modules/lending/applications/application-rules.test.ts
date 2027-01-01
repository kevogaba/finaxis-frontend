import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import type { Check, Finding } from './application-contract';
import {
  applicationFixture,
  appraisalFixture,
  CAPTOR,
  detailFixture,
  financesFixture,
  stageFixture,
} from './application-fixtures';
import {
  activityLabel,
  applicationActs,
  applicationChip,
  applicationNote,
  capturesSomewhere,
  checklist,
  decideByText,
  financeItems,
  findingCells,
  isOpen,
  leftOver,
  loanLimits,
  paperSummary,
  readyToSend,
  requestItems,
  securityText,
  seesFinances,
  takingPart,
} from './application-rules';

const plain = (text: string | undefined) => text?.replace(/\u00a0/g, ' ');
const CAPTURES = ['loan_application.capture', 'loan.view', 'member.view'];
const officer: PermissionHolder = { permissions: CAPTURES, tenantPermissions: CAPTURES };
const SOMEBODY = '64400000-0000-4000-8000-000000000012';
const draft = applicationFixture();

describe('who may do what', () => {
  it('lets only the person who wrote a draft down change it', () => {
    const papers = ['APPLICATION_FORM', 'PROOF_OF_INCOME', 'OTHER'];
    expect(applicationActs(draft, CAPTOR, officer)).toEqual({
      ...{ edit: true, submit: true, withdraw: true, papers },
    });
    expect(applicationActs(draft, SOMEBODY, officer)).toEqual({
      ...{ edit: false, submit: true, withdraw: true, papers: [] },
    });
    // A profile that could not be read is nobody, not the unknown person who wrote it.
    const unknown = applicationFixture({ capturedBy: null });
    expect(applicationActs(unknown, undefined, officer).edit).toBe(false);
  });

  it('offers what fits where the application is', () => {
    const at = (status: 'IN_REVIEW' | 'ACCEPTED' | 'DISBURSED' | 'REJECTED') =>
      applicationActs(applicationFixture({ status }), CAPTOR, officer);
    expect(at('IN_REVIEW')).toEqual({
      ...{ edit: false, submit: false, withdraw: true },
      papers: ['EMPLOYER_CONFIRMATION', 'MINUTE'],
    });
    expect(at('ACCEPTED')).toMatchObject({ withdraw: true, papers: [] });
    expect(at('DISBURSED').withdraw).toBe(false);
    expect(at('REJECTED').withdraw).toBe(false);
  });

  it('counts a permission only at the branch of the application', () => {
    const at = (branch: string): PermissionHolder => ({
      permissions: CAPTURES,
      branchPermissions: Object.fromEntries(CAPTURES.map((code) => [code, [branch]])),
    });
    expect(applicationActs(draft, CAPTOR, at(draft.branchId)).edit).toBe(true);
    expect(applicationActs(draft, CAPTOR, at(SOMEBODY)).submit).toBe(false);
    expect(capturesSomewhere(at(SOMEBODY))).toBe(true);
  });

  it('shows the income to whoever writes the draft, and after that to the permission alone', () => {
    expect(seesFinances(draft, CAPTOR, officer)).toBe(true);
    expect(seesFinances(draft, SOMEBODY, officer)).toBe(false);
    const sent = applicationFixture({ status: 'IN_REVIEW' });
    expect(seesFinances(sent, CAPTOR, officer)).toBe(false);
    expect(
      seesFinances(sent, SOMEBODY, {
        permissions: ['loan_finances.view', 'loan.view'],
        tenantPermissions: ['loan_finances.view', 'loan.view'],
      }),
    ).toBe(true);
  });
});

describe('where an application is', () => {
  it.each([
    ['05-09-2026', { text: '2 days over', late: true }],
    ['06-09-2026', { text: '1 day over', late: true }],
    ['07-09-2026', { text: 'Today', late: false }],
    ['08-09-2026', { text: 'Tomorrow', late: false }],
    ['09-09-2026', null],
  ])('says how near %s is', (decideBy, expected) => {
    const waiting = applicationFixture({ status: 'IN_REVIEW', decideBy });
    expect(decideByText(waiting, '2026-09-07')).toEqual(expected);
  });

  it('says nothing of the last day once it was decided, or when today is unknown', () => {
    const decideBy = '05-09-2026';
    expect(
      decideByText(applicationFixture({ status: 'OFFERED', decideBy }), '2026-09-07'),
    ).toBeNull();
    expect(decideByText(applicationFixture({ status: 'IN_REVIEW', decideBy }), null)).toBeNull();
  });

  it('names the open step of this round only', () => {
    const detail = detailFixture(
      { status: 'IN_REVIEW', round: 2, decideBy: '15-09-2026' },
      stageFixture({ round: 1, status: 'RETURNED' }),
      stageFixture({ round: 2, type: 'COMMITTEE', sequence: 2 }),
    );
    expect(applicationNote(detail)).toMatch(/^Now at: .*committee.*\. Decide by 15 Sept? 2026\.$/);
    expect(
      applicationNote(detailFixture({ status: 'REJECTED', refusalCode: 'TOO_MUCH_DEBT' })),
    ).toBe('Too many other debts.');
    expect(applicationNote(detailFixture({}))).toBeUndefined();
  });

  it('speaks of starting, not of paying out, where only the payments change', () => {
    const agreed = { status: 'ACCEPTED', kind: 'RESCHEDULE' } as const;
    expect(applicationChip(agreed).label).toBe('Agreed, to start');
    expect(applicationChip({ ...agreed, kind: 'TOP_UP' }).label).toBe('Agreed, to pay out');
    expect(applicationNote(detailFixture(agreed))).toMatch(/new payments haven’t started yet/);
    const labels = requestItems(applicationFixture(agreed)).map(({ label }) => label);
    expect(labels).toContain('What changes');
    expect(labels).toContain('Repaid, at most');
    expect(labels).not.toContain('Amount');
  });

  it('tells who took part, the latest first, with a lower amount only where there is one', () => {
    const decision = { by: SOMEBODY, overridden: [], reason: null };
    const parts = takingPart(
      detailFixture(
        { status: 'OFFERED' },
        stageFixture({
          decisions: [
            { ...decision, at: '2026-09-01T09:00:00Z', outcome: 'CONFIRM', amount: '50000' },
          ],
        }),
        stageFixture({
          ...{ sequence: 2, type: 'APPROVAL' },
          decisions: [
            {
              ...{ ...decision, at: '2026-09-02T09:00:00Z', outcome: 'APPROVE', amount: '40000' },
              overridden: ['TENURE'],
            },
          ],
        }),
      ),
    );
    expect(parts.map(({ amount }) => amount)).toEqual(['40000', null, null]);
    expect(parts[0]?.overridden).toHaveLength(1);
    expect(parts[2]?.did).toBe('Wrote the application down');
  });

  it('is open until it was paid, refused, withdrawn or ran out', () => {
    expect(isOpen({ status: 'ACCEPTED' })).toBe(true);
    expect(isOpen({ status: 'EXPIRED' })).toBe(false);
  });
});

describe('before it is sent for review', () => {
  const standing = { status: 'ACTIVE', restrictions: [] as string[] } as const;
  const papers = [{ type: 'APPLICATION_FORM' }, { type: 'PROOF_OF_INCOME' }] as const;
  const states = (...args: Parameters<typeof checklist>) =>
    Object.fromEntries(checklist(...args).map(({ id, state }) => [id, state]));

  it('ticks off what is there', () => {
    expect(states(draft, papers, { ...standing })).toEqual({
      ...{ loan: 'done', insider: 'done', consent: 'done', finances: 'check' },
      ...{ form: 'done', income: 'done', member: 'done' },
    });
  });

  it('is held up by what the platform insists on, not by a paper', () => {
    expect(readyToSend(checklist(draft, [], { ...standing }))).toBe(true);
    const unasked = applicationFixture({ insiderDeclared: null });
    expect(readyToSend(checklist(unasked, papers, { ...standing }))).toBe(false);
    const noConsent = applicationFixture({ creditConsent: null });
    expect(readyToSend(checklist(noConsent, papers, { ...standing }))).toBe(false);
    const suspended = { ...standing, restrictions: ['SUSPENDED'] };
    expect(readyToSend(checklist(draft, papers, suspended))).toBe(false);
  });

  it('claims nothing it could not read', () => {
    expect(states(draft, null, null)).toMatchObject({
      ...{ form: 'check', income: 'check', member: 'check' },
    });
  });

  it('names only the restrictions that stop a loan', () => {
    expect(loanLimits({ ...standing, restrictions: ['SUSPENDED'] })).toHaveLength(1);
    expect(loanLimits({ ...standing, restrictions: ['DORMANT'] })).toEqual([]);
    expect(loanLimits({ status: 'EXITED', restrictions: [] })).toEqual([
      'They are not a member now.',
    ]);
  });
});

describe('what the applicant earns and owes', () => {
  it('takes what was stated off the income', () => {
    expect(leftOver(financesFixture())).toBe('59300.00');
    expect(leftOver(financesFixture({ income: '1000', otherLoans: null }))).toBe('-13500.00');
    expect(leftOver(financesFixture({ income: null }))).toBeNull();
  });

  it('tells what was not stated from nothing', () => {
    const items = financeItems(financesFixture({ income: null, dependants: 0 }));
    expect(items.find(({ label }) => label === 'Income each month')?.value).toBe('Not stated');
    expect(items.find(({ label }) => label === 'People who depend on them')?.value).toBe('0');
    expect(items.some(({ label }) => label === 'Left each month')).toBe(false);
  });
});

describe('the checks', () => {
  const cells = (rule: Check, limit: string | null, figures = {}) => {
    const appraisal = appraisalFixture();
    const finding: Finding = { rule, limit, source: 'PRODUCT', passed: true, overridable: true };
    const { asks, has } = findingCells(finding, {
      ...appraisal,
      figures: { ...appraisal.figures, ...figures },
    });
    return [plain(asks), plain(has)];
  };

  it.each([
    [
      'DEPOSIT_MULTIPLE',
      '3',
      [
        'All loans up to 3 times the deposits',
        'KES 100,000.00 of loans, KES 60,000.00 of deposits',
      ],
    ],
    ['TENURE', '6', ['A member for 6 months', '1 month']],
    ['SHARES', '5000', ['Shares of KES 5,000.00', 'KES 20,000.00']],
    ['EXISTING_LOANS', '2', ['At most 2 loans of this product', '1 running']],
    ['IN_DEFAULT', null, ['No loan in default', 'None in default']],
  ] as const)('puts %s beside what the member has', (rule, limit, expected) => {
    expect(cells(rule, limit)).toEqual(expected);
  });

  it('counts this loan’s own payment in what is left of the pay', () => {
    expect(cells('NET_PAY', '33')[1]).toBe('KES 59,669.00 left of KES 90,000.00');
    expect(cells('NET_PAY', '33', { income: null })[1]).toBe('No income stated');
  });

  it('says where the security stands', () => {
    const line = { kind: 'DEPOSITS', coverPercent: '30' } as const;
    expect(securityText({ ...line, state: 'MET', reasons: [] })).toBe('There is enough.');
    expect(securityText({ ...line, state: 'NOT_MET', reasons: ['DEPOSITS_TOO_LOW'] })).toContain(
      'free deposits',
    );
    expect(securityText({ ...line, state: 'NOT_MET', reasons: ['SOMETHING_NEW'] })).toBe(
      'Something new.',
    );
  });
});

describe('small words', () => {
  it('names a code that is not on the list', () => {
    expect(activityLabel('TRADE')).toBe('Trade');
    expect(activityLabel('FISH_FARMING')).toBe('Fish farming');
    expect(activityLabel('constructor')).not.toContain('function');
  });

  it('sizes a file', () => {
    const file = { id: CAPTOR, type: 'OTHER', addedBy: CAPTOR, addedAt: '' } as const;
    expect(paperSummary({ ...file, contentType: 'application/pdf', sizeBytes: 12 })).toBe(
      'PDF, 1 KB',
    );
    expect(paperSummary({ ...file, contentType: 'image/png', sizeBytes: 3 * 1024 * 1024 })).toBe(
      'PNG image, 3.0 MB',
    );
  });
});
