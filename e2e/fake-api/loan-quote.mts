import type { FakeLoanCharge, FakeLoanTerms } from './loan-terms.mts';

/**
 * What a loan would be under a version's terms (platform #607, `LoanSchedule`, `LoanQuotes` and
 * `EffectiveRate`). Plain numbers are exact enough here: no test lends more than a few million.
 */

export interface FakeQuoteLine {
  number: number;
  /** ISO. */
  dueOn: string;
  principal: number;
  interest: number;
  charges: number;
  left: number;
}
export interface FakeQuote {
  amount: number;
  deducted: number;
  capitalised: number;
  principal: number;
  charges: { charge: FakeLoanCharge; amount: number }[];
  lines: FakeQuoteLine[];
  yearlyCost: number;
}

const DAY = 86_400_000;
const dayOf = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY;
const isoOf = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);

/** Rounds to [step], a tie to the even one. The nudge forgives what binary fractions lose. */
function halfEven(value: number, step: number): number {
  const parts = value / step;
  const floor = Math.floor(parts + 1e-9);
  const rest = parts - floor;
  const up = Math.abs(rest - 0.5) < 1e-9 ? floor % 2 !== 0 : rest > 0.5;
  return tidy((up ? floor + 1 : floor) * step);
}
const tidy = (value: number) => Math.round(value * 1e6) / 1e6;
const halfUp = (value: number, step: number) => tidy(Math.floor(value / step + 0.5 + 1e-9) * step);
const down = (value: number, step: number) => tidy(Math.floor(value / step + 1e-9) * step);

const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
function onDay(iso: string, months: number, day: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  const first = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const [year, month] = [first.getUTCFullYear(), first.getUTCMonth()];
  return isoOf(Date.UTC(year, month, Math.min(day, daysIn(year, month))) / DAY);
}

const MONTHS = { MONTHLY: 1, QUARTERLY: 3 } as const;
const WEEKS = { WEEKLY: 7, FORTNIGHTLY: 14 } as const;

function dueDates({ repayment }: FakeLoanTerms, start: string, count: number): string[] {
  const { frequency, due_day: dueDay, first_instalment_days: wait } = repayment;
  const all = Array.from({ length: count }, (_, index) => index);
  if (frequency === 'WEEKLY' || frequency === 'FORTNIGHTLY') {
    const step = WEEKS[frequency];
    const first = Math.max(dayOf(start) + wait, dayOf(start) + step);
    return all.map((index) => isoOf(first + index * step));
  }
  const step = MONTHS[frequency];
  const own = Number(start.slice(8, 10));
  const day = dueDay ?? own;
  const earliest = Math.max(
    dayOf(start) + Math.max(wait, 1),
    dayOf(onDay(start, dueDay === null ? step : step - 1, own)),
  );
  let months = 0;
  while (dayOf(onDay(start, months, day)) < earliest) months += 1;
  return all.map((index) => onDay(start, months + index * step, day));
}

/** The part of a year between two days. */
function partOfYear(from: string, until: string, count: FakeLoanTerms['interest']['day_count']) {
  const days = dayOf(until) - dayOf(from);
  if (count === 'ACTUAL_365') return days / 365;
  if (count === 'ACTUAL_360') return days / 360;
  if (count === 'THIRTY_360') {
    const bankDay = (iso: string) => {
      const [year = 0, month = 0, day = 0] = iso.split('-').map(Number);
      return (year * 12 + month) * 30 + Math.min(day, 30);
    };
    return (bankDay(until) - bankDay(from)) / 360;
  }
  let part = 0;
  for (let day = dayOf(from); day < dayOf(until); day += 1) {
    part += 1 / (daysIn(Number(isoOf(day).slice(0, 4)), 1) === 29 ? 366 : 365);
  }
  return part;
}

export function chargeOn(amount: number, charge: FakeLoanCharge, cent: number): number {
  const stated =
    charge.basis === 'FLAT'
      ? Number(charge.value)
      : halfEven((amount * Number(charge.value)) / 100, cent);
  const least = charge.minimum === null ? stated : Math.max(stated, Number(charge.minimum));
  return charge.maximum === null ? least : Math.min(least, Number(charge.maximum));
}

/** The quote, or `null` when the amount is too small for its charges or for so many instalments. */
export function fakeQuote(
  terms: FakeLoanTerms,
  amount: number,
  instalments: number,
  startsOn: string,
  digits: number,
): FakeQuote | null {
  const cent = 10 ** -digits;
  const charges = terms.charges
    .filter(({ timing }) => timing !== 'AT_PAYOFF')
    .map((charge) => ({ charge, amount: chargeOn(amount, charge, cent) }));
  const sum = (timing: FakeLoanCharge['timing']) =>
    tidy(
      charges
        .filter(({ charge }) => charge.timing === timing)
        .reduce((total, one) => total + one.amount, 0),
    );
  const [deducted, capitalised, periodic] = [sum('DEDUCTED'), sum('CAPITALISED'), sum('PERIODIC')];
  if (amount - deducted <= 0) return null;
  const principal = tidy(amount + capitalised);
  const lines = scheduleOf(terms, principal, instalments, startsOn, cent, periodic);
  if (lines === null) return null;
  const yearlyCost = yearlyCostOf(amount - deducted, startsOn, lines);
  return { amount, deducted, capitalised, principal, charges, lines, yearlyCost };
}

function scheduleOf(
  terms: FakeLoanTerms,
  principal: number,
  instalments: number,
  startsOn: string,
  cent: number,
  periodic: number,
): FakeQuoteLine[] | null {
  const { method, annual_rate: rate, day_count: dayCount } = terms.interest;
  const { rounding_step: roundingStep, interest_grace: interestGrace } = terms.repayment;
  const step = Number(roundingStep);
  const grace = method === 'BULLET' ? instalments - 1 : terms.repayment.principal_grace;
  const dates = dueDates(terms, startsOn, instalments);
  const parts = dates.map((until, index) =>
    partOfYear(dates[index - 1] ?? startsOn, until, dayCount),
  );
  const yearly = Number(rate) / 100;
  const paying = instalments - grace;
  const flatInterest = halfEven(principal * yearly * parts.reduce((a, b) => a + b, 0), cent);
  let worth = 1;
  let worths = 0;
  parts.slice(grace).forEach((part) => {
    worth /= 1 + yearly * part;
    worths += worth;
  });
  const exact =
    method === 'FLAT'
      ? principal / paying + flatInterest / instalments
      : method === 'REDUCING_ANNUITY'
        ? principal / worths
        : principal / paying;
  const build = (equal: number): FakeQuoteLine[] | null => {
    let left = principal;
    let carried = 0;
    let flatLeft = flatInterest;
    const lines: FakeQuoteLine[] = [];
    for (let index = 0; index < instalments; index += 1) {
      const last = index === instalments - 1;
      const share = last ? flatLeft : down(flatInterest / instalments, cent);
      flatLeft = tidy(flatLeft - share);
      const earned =
        method === 'FLAT' ? share : halfEven(left * yearly * (parts[index] ?? 0), cent);
      const ofEqual = method === 'FLAT' || method === 'REDUCING_ANNUITY' ? equal - earned : equal;
      const due = last ? left : index < grace ? 0 : tidy(Math.min(ofEqual, left));
      if (index >= grace && due <= 0) return null;
      left = tidy(left - due);
      const waits = index < interestGrace;
      const interest = waits ? 0 : tidy(earned + carried);
      carried = waits ? tidy(carried + earned) : 0;
      lines.push({
        ...{ number: index + 1, dueOn: dates[index] ?? startsOn, principal: due, interest, left },
        charges: waits ? 0 : periodic,
      });
    }
    return lines;
  };
  return build(halfUp(exact, step)) ?? build(down(exact, step));
}

/** The yearly cost of what is paid beside what is received, compounded (`EffectiveRate`). */
function yearlyCostOf(received: number, startsOn: string, lines: readonly FakeQuoteLine[]) {
  const paid = lines.map((line) => ({
    total: line.principal + line.interest + line.charges,
    days: dayOf(line.dueOn) - dayOf(startsOn),
  }));
  let daily = 1;
  for (let turn = 0; turn < 60; turn += 1) {
    const value = paid.reduce((sum, { total, days }) => sum + total * daily ** days, 0) - received;
    const slope = paid.reduce(
      (sum, { total, days }) => sum + total * days * daily ** (days - 1),
      0,
    );
    daily -= value / slope;
  }
  return halfUp((1 / daily ** 365 - 1) * 100, 0.01);
}
