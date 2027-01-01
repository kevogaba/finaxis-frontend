import type { Loan, LoanStatement } from './loan-contract';

const id = (n: number) => `64100000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** A running loan that is paid on time, for tests. */
export const loanFixture = (change: Partial<Loan> = {}): Loan => ({
  id: id(1000),
  loanNumber: 'L-000001',
  memberId: id(1),
  branchId: id(2),
  applicationId: id(3),
  productId: id(4),
  productName: 'Normal loan',
  productVersionId: id(5),
  currencyCode: 'KES',
  annualRate: '12',
  lent: '120000.00',
  plan: 1,
  replacesLoanId: null,
  status: 'ACTIVE',
  paidOutOn: '10-03-2026',
  endsOn: '05-04-2028',
  closedOn: null,
  owed: {
    principal: '92518.56',
    interest: '60.834122',
    fees: '0.00',
    penalty: '0.00',
    total: '92579.394122',
  },
  principalDue: '0.00',
  interestDue: '0.00',
  lateSince: null,
  daysLate: 0,
  payments: { paid: 6, of: 24, next: { on: '05-10-2026', amount: '5642.00' } },
  ...change,
});

/** Two months late, with a penalty. */
export const lateLoanFixture = (): Loan =>
  loanFixture({
    owed: {
      principal: '63299.15',
      interest: '1826.221359',
      fees: '0.00',
      penalty: '520.00',
      total: '65645.371359',
    },
    principalDue: '12819.40',
    interestDue: '1784.60',
    lateSince: '05-07-2026',
    daysLate: 64,
    payments: { paid: 4, of: 18, next: { on: '05-10-2026', amount: '4868.00' } },
  });

export const loanStatementFixture = (change: Partial<LoanStatement> = {}): LoanStatement => ({
  currencyCode: 'KES',
  from: '01-04-2026',
  to: '30-04-2026',
  openingBalance: '120000.00',
  closingBalance: '115383.75',
  lines: [
    {
      movementId: id(1002),
      type: 'REPAYMENT',
      valueDate: '05-04-2026',
      amount: '-4616.25',
      balance: '115383.75',
    },
  ],
  nextCursor: null,
  ...change,
});
