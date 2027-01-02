import { fakeQuote } from './loan-quote.mts';
import type { FakeLoanTerms } from './loan-terms.mts';
import type { FakeLoan, FakeLoanMovement } from './state.mts';

/** A seeded loan and what moved it, worked out from its terms so that its figures always agree. */
export interface SeededLoan {
  /** The last three digits of its ids, in the 64 block. */
  n: number;
  terms: FakeLoanTerms;
  instalments: number;
  /** How many instalments were paid, each on its day. */
  paid: number;
  /** Cleared on this day, whatever was left. ISO. */
  clearedOn?: string;
  loan: Omit<
    FakeLoan,
    'id' | 'annualRate' | 'status' | 'closedOn' | 'plan' | 'plans' | 'paid' | 'payouts'
  > &
    Partial<Pick<FakeLoan, 'status' | 'closedOn' | 'payouts' | 'annualRate'>>;
}

const id = (block: string, n: number, part: number) =>
  `64${block}00000-0000-4000-8000-${String(n * 1000 + part).padStart(12, '0')}`;
const money = (value: number) => value.toFixed(2);

export const loanIdOf = (n: number) => id('1', n, 0);
export const loanPayoutId = (n: number, part = 1) => id('3', n, part);

/** One plan of payments as the platform keeps it. */
export function planLines(
  terms: FakeLoanTerms,
  amount: number,
  instalments: number,
  startsOn: string,
) {
  const quote = fakeQuote({ ...terms, charges: [] }, amount, instalments, startsOn, 2);
  if (quote === null) throw new Error('The seeded loan has no plan of payments');
  return quote.lines.map((line, index) => ({
    number: line.number,
    periodFrom: quote.lines[index - 1]?.dueOn ?? startsOn,
    dueOn: line.dueOn,
    principal: money(line.principal),
    interest: money(line.interest),
    fees: money(line.charges),
  }));
}

export const loanMovement = (
  n: number,
  part: number,
  type: FakeLoanMovement['type'],
  valueDate: string,
  parts: Partial<FakeLoanMovement['parts']>,
  more: Partial<FakeLoanMovement> = {},
): FakeLoanMovement => ({
  id: id('2', n, part),
  loanId: loanIdOf(n),
  type,
  valueDate,
  parts: { principal: '0.00', interest: '0.00', fees: '0.00', penalty: '0.00', ...parts },
  paidFrom: type === 'REPAYMENT' ? 'RECEIPT' : null,
  reversesMovementId: null,
  ...more,
});

export function seededLoan({ n, terms, instalments, paid, clearedOn, loan }: SeededLoan): {
  loan: FakeLoan;
  movements: FakeLoanMovement[];
} {
  const amount = Number(loan.lent);
  const lines = planLines(terms, amount, instalments, loan.paidOutOn);
  const settled = lines.slice(0, paid);
  const left = amount - settled.reduce((sum, line) => sum + Number(line.principal), 0);
  const movements = [
    loanMovement(n, 1, loan.applicationId === null ? 'OPENING' : 'DISBURSEMENT', loan.paidOutOn, {
      principal: money(amount),
    }),
    ...settled.map((line, index) =>
      loanMovement(n, index + 2, 'REPAYMENT', line.dueOn, {
        principal: money(-Number(line.principal)),
        interest: money(-Number(line.interest)),
      }),
    ),
    ...(clearedOn === undefined
      ? []
      : [loanMovement(n, 99, 'REPAYMENT', clearedOn, { principal: money(-left) })]),
  ];
  return {
    loan: {
      annualRate: terms.interest.annual_rate,
      status: clearedOn === undefined ? 'ACTIVE' : 'CLOSED',
      closedOn: clearedOn ?? null,
      payouts: [],
      ...loan,
      id: loanIdOf(n),
      plan: 1,
      plans: [lines],
      paid,
    },
    movements,
  };
}
