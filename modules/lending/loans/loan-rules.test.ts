import { describe, expect, it } from 'vitest';
import type { RepaymentOutlook } from './loan-contract';
import { lateLoanFixture, loanFixture } from './loan-fixtures';
import {
  aboutItems,
  addedRepaid,
  besideTheLoan,
  clearanceRows,
  instalmentChip,
  loanChip,
  movementCells,
  nextPayment,
  overdueNote,
  overdueOf,
  owedRows,
  viewsLoans,
  outlookText,
} from './loan-rules';

const plain = (text: string | undefined) => text?.replace(/\u00a0/g, ' ');
const closed = loanFixture({ status: 'CLOSED', closedOn: '10-03-2026', payments: null });

describe('a loan in the list', () => {
  it('says how late it is before that it runs', () => {
    expect(loanChip(loanFixture())).toEqual({ label: 'Running', tone: 'success' });
    expect(loanChip(lateLoanFixture())).toEqual({ label: '64 days late', tone: 'error' });
    expect(loanChip(loanFixture({ daysLate: 1 })).label).toBe('1 day late');
    // What a loan owed when it was closed says nothing any more.
    expect(loanChip({ ...closed, daysLate: 3 })).toEqual({ label: 'Repaid', tone: 'default' });
  });

  it('shows what is overdue before the next payment', () => {
    expect(nextPayment(loanFixture())?.when).not.toBe('Overdue');
    const late = nextPayment(lateLoanFixture());
    expect([plain(late?.amount), late?.when]).toEqual(['KES 15,124.00', 'Overdue']);
    expect(nextPayment(closed)).toBeNull();
  });

  it('is read by a holder at any branch', () => {
    expect(viewsLoans({ permissions: [], branchPermissions: { 'loan.view': ['one'] } })).toBe(true);
    expect(viewsLoans({ permissions: ['loan_product.view'] })).toBe(false);
  });
});

describe('what is owed', () => {
  it('counts penalties and fees as overdue as soon as they are charged', () => {
    expect(overdueOf(lateLoanFixture())).toBe('15124.00');
    expect(plain(overdueNote(lateLoanFixture()))).toMatch(/^KES 15,124\.00 is overdue since/);
    expect(overdueNote(loanFixture())).toBeUndefined();
    expect(owedRows(lateLoanFixture()).map(({ due }) => due)).toEqual([
      '12819.40',
      '1784.60',
      '0.00',
      '520.00',
    ]);
  });

  it('rounds interest, which is earned to six decimals, to whole cents', () => {
    expect(besideTheLoan(loanFixture()).map(({ value }) => plain(value))).toEqual([
      'KES 60.83',
      'KES 0.00',
      'KES 0.00',
    ]);
  });
});

describe('the facts of a loan', () => {
  const facts = (loan: Parameters<typeof aboutItems>[0]) =>
    Object.fromEntries(aboutItems(loan).map(({ label, value }) => [label, plain(value)]));

  it('tells how far the payments are, and when a finished loan ended', () => {
    expect(facts(loanFixture())).toMatchObject({
      'Payments made': '6 of 24',
      Interest: '12% a year',
    });
    expect(facts(loanFixture({ payments: { paid: 24, of: 24, next: null } }))).toMatchObject({
      'Next payment': 'None to come',
    });
    expect(Object.keys(facts(closed))).toEqual(['Lent', 'Interest', 'Ended']);
  });
});

describe('the rows of a loan', () => {
  it('marks the first payment that is not made, late or next', () => {
    const at = (number: number, loan = loanFixture()) => instalmentChip({ number }, loan)?.label;
    expect([at(6), at(7), at(8)]).toEqual(['Paid', 'Next', undefined]);
    expect(at(5, lateLoanFixture())).toBe('Late');
    expect(instalmentChip({ number: 1 }, closed)).toBeNull();
  });

  it('shows what a movement did to each part, and nothing for a part it left alone', () => {
    const cells = movementCells(
      {
        parts: {
          principal: '1284.00',
          interest: '-1284.00',
          fees: '0.00',
          penalty: '0.00',
          total: '0.00',
        },
      },
      'KES',
    );
    expect(plain(cells.loan)).toBe('+KES 1,284.00');
    expect(plain(cells.interest)).toBe('−KES 1,284.00');
    expect(cells.other).toBe('');
  });

  it('puts a statement line in one of its two columns', () => {
    expect(plain(addedRepaid('-4616.25', 'KES').repaid)).toBe('KES 4,616.25');
    expect(addedRepaid('-4616.25', 'KES').added).toBe('');
    expect(addedRepaid('100.00', 'KES').repaid).toBe('');
  });

  it('lists the charges for clearing early after the debt', () => {
    const rows = clearanceRows({
      on: '07-09-2026',
      currencyCode: 'KES',
      owed: loanFixture().owed,
      charges: [
        {
          code: 'EARLY',
          name: 'Early repayment',
          timing: 'AT_PAYOFF',
          role: 'FEES',
          amount: '500.00',
        },
      ],
      total: '93079.39',
    });
    expect(rows.at(-1)).toEqual({ label: 'Early repayment', amount: '500.00' });
    expect(rows).toHaveLength(5);
  });
});

describe('outlookText', () => {
  const outlook = (change: Partial<RepaymentOutlook> = {}): RepaymentOutlook => ({
    currencyCode: 'KES',
    charges: [],
    clears: false,
    changesPlan: true,
    before: { payments: 18, nextAmount: '5642.00', endsOn: '05-04-2028' },
    after: { payments: 17, nextAmount: '5642.00', endsOn: '05-03-2028' },
    ...change,
  });
  const text = (change?: Partial<RepaymentOutlook>) =>
    outlookText(outlook(change)).replaceAll('\u00a0', ' ');

  it('says how much sooner the loan ends', () => {
    expect(text()).toBe(
      'The loan ends on 5 Mar 2028, 1 payment sooner. Each payment stays KES 5,642.00.',
    );
  });

  it('says how much smaller the payments get', () => {
    const after = { payments: 18, nextAmount: '4800.00', endsOn: '05-04-2028' };
    expect(text({ after })).toBe(
      'The loan ends as planned. The next payment becomes KES 4,800.00 instead of KES 5,642.00.',
    );
  });

  it('says when it clears the loan, and what that costs', () => {
    const fee = { code: 'EARLY', name: 'Early fee', amount: '900.00' };
    const charges = [fee] as unknown as RepaymentOutlook['charges'];
    expect(text({ clears: true, charges })).toBe(
      'This clears the loan. It includes Early fee, KES 900.00.',
    );
  });

  it('says when nothing changes', () => {
    expect(text({ changesPlan: false })).toMatch(/the rest stays as planned/);
  });
});
