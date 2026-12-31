import { describe, expect, it } from 'vitest';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import {
  declarationSchema,
  declarationTotalsSchema,
  type Declaration,
  type DeclarationTotals,
} from './interest-contract';
import {
  approvalEffect,
  bylawsNote,
  declarationStatus,
  declarationTitle,
  interestActs,
  isWorking,
  paymentEffect,
  paymentSteps,
  rateText,
  shareStatus,
  statusOptions,
  yearText,
} from './interest-rules';
import { declarationsApiPath, parseDeclarationQuery, parseShareQuery } from './interest-query';
import { declareInterestSchema } from './interest-schemas';

const plain = (text: string) => text.replace(/\u00a0/g, ' ');
const ME = '10000000-0000-4000-8000-000000000001';
const OTHER = '10000000-0000-4000-8000-000000000002';
const THIRD = '10000000-0000-4000-8000-000000000003';
const ID = '10000000-0000-4000-8000-000000000010';

const year: Declaration = declarationSchema.parse({
  id: ID,
  bosa_product_id: ID,
  product_code: 'BOSA',
  kind: 'YEAR',
  status: 'PENDING',
  rate_percent: '9.5000',
  year_start_date: '01-01-2025',
  year_end_date: '31-12-2025',
  basis: 'WEIGHTED_AVERAGE',
  interest_source: 'EXPENSE',
  appropriation_id: null,
  effective_from: null,
  currency_code: 'KES',
  total_gross: '8170.00',
  meeting_minute_attached: false,
  declared_by: OTHER,
  declared_at: '2026-09-02T08:15:00Z',
  decided_by: null,
  decided_at: null,
  decision_reason: null,
  self_approved: false,
  reversed_by: null,
  reversed_on: null,
  reversal_reason: null,
});
const leaving: Declaration = {
  ...year,
  kind: 'INTERIM',
  ratePercent: '7.0000',
  yearStart: null,
  yearEnd: null,
  effectiveFrom: '02-02-2026',
};
const totals: DeclarationTotals = declarationTotalsSchema.parse({
  accounts: 2,
  gross_amount: '8170.00',
  tax_percent: '5.0000',
  expected_tax_amount: '408.50',
  expected_net_amount: '7761.50',
  withholding_tax_amount: '0.00',
  paid_amount: '0.00',
  owed_amount: '8170.00',
  currency_code: 'KES',
});

const codes = [
  ...['bosa_deposit.view', 'bosa_interest.prepare', 'bosa_interest.approve'],
  ...['journal.view', 'journal.reverse'],
];
const holds = (...permissions: string[]) => ({
  userId: ME,
  holder: { permissions, tenantPermissions: permissions },
});
const everything = holds(...codes);
const acts = (
  declaration: Declaration,
  caller = everything,
  secondPerson: SwitchState = 'on',
  cost: DeclarationTotals | null = totals,
) => interestActs(declaration, cost, caller, secondPerson);

describe('a declaration in words', () => {
  it('names a calendar year by its number, and any other by both ends', () => {
    expect(yearText(year)).toBe('2025');
    expect(yearText({ yearStart: '01-07-2024', yearEnd: '30-06-2025' })).toBe(
      '1 Jul 2024 to 30 Jun 2025',
    );
    expect(declarationTitle(year, 'Member deposits')).toBe('Member deposits, 2025');
    expect(rateText(year)).toBe('9.5% for the year');
    expect(declarationTitle(leaving, 'Member deposits')).toBe(
      'Member deposits, rate for people who leave',
    );
    expect(rateText(leaving)).toBe('7% a year from 2 Feb 2026');
  });

  it('says what a status means for each kind', () => {
    expect(declarationStatus({ kind: 'YEAR', status: 'APPROVED' }).label).toBe('Being recorded');
    expect(declarationStatus({ kind: 'INTERIM', status: 'APPROVED' }).label).toBe('Approved');
    expect(statusOptions('INTERIM').map(({ label }) => label)).toEqual([
      ...['Pending approval', 'Approved', 'Rejected', 'Taken back'],
    ]);
    expect(statusOptions('YEAR')).toHaveLength(9);
    expect(isWorking({ kind: 'YEAR', status: 'DRAFT' })).toBe(true);
    expect(isWorking({ kind: 'INTERIM', status: 'APPROVED' })).toBe(false);
  });

  it('says how the by-laws work it out, or that they don’t say', () => {
    expect(bylawsNote(null)).toContain('They say how the interest is worked out');
    expect(bylawsNote({ depositInterestBasis: null, depositInterestSource: null })).toContain(
      'can’t be declared',
    );
    expect(
      bylawsNote({ depositInterestBasis: 'WEIGHTED_AVERAGE', depositInterestSource: null }),
    ).toMatch(/Under today’s it is worked out on .* and paid from /);
  });

  it('says what approving and paying do, with the amount', () => {
    expect(plain(approvalEffect(totals))).toMatch(
      /^This records KES 8,170\.00 as owed to members on 2 accounts\. Nobody is paid yet/,
    );
    expect(plain(paymentEffect(totals, 'POSTED'))).toContain('This pays KES 8,170.00');
    expect(plain(paymentEffect({ ...totals, owed: '1900.00' }, 'PAYING'))).toBe(
      'This tries again to pay KES 1,900.00 that is still owed. Nobody is paid twice.',
    );
  });

  it('counts the steps to the members’ money, and says who still waits', () => {
    const done = (status: Declaration['status'], minuteAttached: boolean) =>
      paymentSteps({ status, minuteAttached }, totals).map((step) => step.done);
    expect(done('APPROVED', false)).toEqual([false, false, false]);
    expect(done('POSTED', true)).toEqual([true, true, false]);
    expect(done('PAID', true)).toEqual([true, true, true]);
    const [, , paid] = paymentSteps({ status: 'PAYING', minuteAttached: true }, totals);
    expect(plain(paid?.detail ?? '')).toContain('KES 8,170.00 is still owed');
  });

  it('says where a share went', () => {
    expect(shareStatus({ paidOn: '10-03-2026', paidRoute: 'DEPOSITS' }, 'PAYING').label).toBe(
      'Paid',
    );
    expect(shareStatus({ paidOn: null, paidRoute: null }, 'PAYING').label).toBe('Still owed');
    expect(shareStatus({ paidOn: null, paidRoute: null }, 'PENDING').label).toBe('Not owed yet');
    expect(shareStatus({ paidOn: null, paidRoute: null }, 'REVERSED').label).toBe('Undone');
  });
});

describe('what a person can do with a declaration', () => {
  it('lets a second person decide, and only with the totals in front of them', () => {
    expect(acts(year, holds('bosa_deposit.view', 'bosa_interest.approve'))).toMatchObject({
      acts: ['approve', 'reject'],
      note: expect.stringContaining('Nobody is paid until') as string,
    });
    expect(acts(year, everything, 'on', null).acts).toEqual(['reject', 'minute']);
    const noTax = { ...totals, taxPercent: null, tax: null, net: null };
    const unknown = acts(year, everything, 'on', noTax);
    expect(unknown.acts).toEqual(['reject', 'minute']);
    expect(unknown.note).toContain("this can't be approved");
    expect(acts(year, holds('bosa_deposit.view')).acts).toEqual([]);
    // A rate for people who leave has no totals to see.
    expect(acts(leaving, everything, 'on', null).acts).toEqual(['approve', 'reject']);
  });

  it('keeps whoever declared it from approving, unless the institution lets them', () => {
    const own = { ...year, declaredBy: ME };
    expect(acts(own)).toEqual({
      acts: ['withdraw', 'minute'],
      note: 'You proposed this interest, so someone else must approve it.',
    });
    expect(acts(own, everything, 'off').acts).toEqual(['approve', 'withdraw', 'minute']);
  });

  it('pays once the minute is attached and the tax is known', () => {
    const posted: Declaration = { ...year, status: 'POSTED', decidedBy: THIRD };
    expect(acts(posted).acts).toEqual(['reverse', 'minute']);
    const ready = { ...posted, minuteAttached: true };
    expect(acts(ready).acts).toEqual(['pay', 'reverse', 'minute']);
    const noTax = acts(ready, everything, 'on', { ...totals, taxPercent: null });
    expect(noTax.acts).toEqual(['reverse', 'minute']);
    expect(noTax.note).toContain("doesn't state the tax");
    expect(acts({ ...ready, status: 'PAYING' }).acts).toEqual(['pay']);
    expect(acts({ ...ready, status: 'PAID' }).acts).toEqual([]);
  });

  it('never lets whoever approved it undo it', () => {
    expect(acts({ ...year, status: 'POSTED', decidedBy: ME }).acts).toEqual(['minute']);
    const own: Declaration = { ...year, status: 'POSTED', decidedBy: THIRD, declaredBy: ME };
    expect(acts(own).acts).toEqual(['minute']);
    expect(acts(own, everything, 'off').acts).toEqual(['reverse', 'minute']);
  });

  it('waits while the platform works on it', () => {
    expect(acts({ ...year, status: 'APPROVED' }).acts).toEqual(['minute']);
    expect(acts({ ...year, status: 'DRAFT', declaredBy: ME }).acts).toEqual(['withdraw', 'minute']);
  });
});

describe('the addresses and the form', () => {
  it('drops what isn’t valid from the address', () => {
    const query = parseDeclarationQuery(
      new URLSearchParams('product_id=x&status=NONE&page=1&size=20'),
    );
    expect(query).toEqual({ productId: undefined, status: undefined, page: 1, size: 20 });
    expect(declarationsApiPath('INTERIM', { ...query, status: 'PENDING' })).toBe(
      '/api/v1/deposits/bosa-interest-declarations?kind=INTERIM&status=PENDING&page=1&size=20',
    );
    expect(parseShareQuery(new URLSearchParams('show=owed')).owed).toBe(true);
    expect(parseShareQuery(new URLSearchParams('show=all')).owed).toBe(false);
  });

  it('takes a percentage up to 100, and a year with or without a surplus', () => {
    const values = { productId: ID, fiscalYearId: ID, ratePercent: '9.5', appropriationId: '' };
    expect(declareInterestSchema.safeParse(values).success).toBe(true);
    for (const ratePercent of ['', '-1', '100.01', '9.12345', 'nine']) {
      expect(declareInterestSchema.safeParse({ ...values, ratePercent }).success).toBe(false);
    }
  });
});
