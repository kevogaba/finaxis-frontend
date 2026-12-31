import type { StatusTone } from '@/components/data-display/status-chip';
import { compareAmounts, isPositiveAmount } from '@/lib/accounting/money';
import { formatBusinessDate } from '@/lib/format';
import type { DepositAccount } from '../accounts/deposit-account-contract';
import { accountPath } from '../accounts/deposit-account-rules';
import type { SavingsRules } from '../products/deposit-product-contract';
import { formatMoney, isTerm, percent } from '../products/deposit-product-rules';
import type { DepositTerm, EarlyEnding, TermInstruction, TermStatus } from './term-contract';

const at = (page: string) => (accountId: string) => `${accountPath('savings', accountId)}/${page}`;
export const termsPath = at('terms');
export const placeTermPath = at('place');
export const termEndPath = at('term-end');
export const endEarlyPath = at('end-early');

export const INSTRUCTION_LABELS: Record<TermInstruction, string> = {
  ROLL_PRINCIPAL: 'Place the money again, leave the interest here',
  ROLL_ALL: 'Place the money and the interest again',
  TRANSFER: 'Move everything to another savings account',
  PAY_OUT: 'Pay everything to the member',
};

export const TERM_STATUS: Record<TermStatus, { label: string; tone: StatusTone }> = {
  RUNNING: { label: 'Running', tone: 'success' },
  ROLLED: { label: 'Placed again', tone: 'default' },
  ENDED: { label: 'Ended', tone: 'default' },
  MATURED: { label: 'Ended, money waiting', tone: 'warning' },
  ENDED_EARLY: { label: 'Ended early', tone: 'default' },
};

const count = (value: number, unit: string) => `${String(value)} ${unit}${value === 1 ? '' : 's'}`;
export const monthsText = (months: number) => count(months, 'month');
export const daysText = (days: number) => count(days, 'day');
export const rateText = (rate: string) => `${percent(rate)} a year`;

/** What the form of an account's deposit does now: place one, change what happens at the end of a
 * running one, or ask for a call deposit back. */
export type TermMode = 'place' | 'change' | 'call';

/** What a deposit's own forms can do now, or `null` when nothing. `term` is the running one. */
export function termMode(
  { productType, status, savings }: Pick<DepositAccount, 'productType' | 'status' | 'savings'>,
  term: Pick<DepositTerm, 'endsOn'> | null,
): TermMode | null {
  if (!isTerm(productType) || status === 'CLOSED') return null;
  if (savings?.termRunning) {
    if (term === null) return null;
    return term.endsOn === null ? 'call' : 'change';
  }
  return status === 'OPEN' ? 'place' : null;
}

export const placeTitle = (type: DepositAccount['productType']) =>
  type === 'CALL' ? 'Place a call deposit' : 'Place a fixed deposit';
export const MODE_LABELS: Record<Exclude<TermMode, 'place'>, string> = {
  change: 'Change what happens at the end',
  call: 'Ask for the money back',
};

const DIGITS = 6;
/** A decimal string as millionths. */
function millionths(value: string): bigint {
  const [whole = '0', fraction = ''] = value.split('.');
  return BigInt(whole + fraction.slice(0, DIGITS).padEnd(DIGITS, '0'));
}

/** What `principal` earns a year in percent, as the platform works it out when the term starts. */
export function rateFor(
  principal: string,
  { rateTiers, tierMethod }: Pick<SavingsRules, 'rateTiers' | 'tierMethod'>,
  minimumInterestBalance: string,
): string {
  if (!isPositiveAmount(principal) || compareAmounts(principal, minimumInterestBalance) < 0) {
    return '0';
  }
  const reached = rateTiers.filter(({ from }) => compareAmounts(from, principal) <= 0);
  if (tierMethod !== 'SLICE') return reached.at(-1)?.rate ?? '0';
  const total = millionths(principal);
  // Typed with more decimals than any currency has: the form refuses it, after this preview.
  if (total === BigInt(0)) return '0';
  // Each slice at its own rate, weighed by its size.
  const weighed = reached.reduce((sum, { from, rate }, index) => {
    const until = reached[index + 1]?.from;
    const slice = (until === undefined ? total : millionths(until)) - millionths(from);
    return sum + slice * millionths(rate);
  }, BigInt(0));
  const twice = BigInt(2);
  let rate = weighed / total;
  const rest = (weighed % total) * twice;
  if (rest > total || (rest === total && rate % twice === BigInt(1))) rate += BigInt(1);
  const text = rate.toString().padStart(DIGITS + 1, '0');
  return `${text.slice(0, -DIGITS)}.${text.slice(-DIGITS)}`.replace(/\.?0+$/, '');
}

/** The day `months` after an ISO date, or the month's last day where it has no such day. */
export function monthsAfter(iso: string, months: number): string {
  const [year = 0, month = 1, day = 1] = iso.split('-').map(Number);
  const last = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, last)))
    .toISOString()
    .slice(0, 10);
}

/** What happens to the money at the end, in words. `target` is the account it moves to. */
export function atTheEnd(term: DepositTerm, target: string | null): string {
  if (term.instruction === null) return 'The member says so when they ask for the money back';
  if (term.instruction !== 'TRANSFER') return INSTRUCTION_LABELS[term.instruction];
  return `Move everything to ${target ?? 'another savings account'}`;
}

/** What the member keeps of the interest when the term ends early. */
export function earlyText({ earlyInterestPercent }: Pick<DepositTerm, 'earlyInterestPercent'>) {
  if (!isPositiveAmount(earlyInterestPercent)) {
    return 'The member keeps all of the money and none of the interest';
  }
  return compareAmounts(earlyInterestPercent, '100') === 0
    ? 'The member keeps all of the money and the interest'
    : `The member keeps all of the money and ${percent(earlyInterestPercent)} of the interest`;
}

export const endsOnNote = (endsOn: string) =>
  `No money goes in or out until ${formatBusinessDate(endsOn, 'short')}.`;

/** What a running term's own card says. */
export function termItems(
  term: DepositTerm,
  target: string | null,
): { label: string; value: string }[] {
  const day = (iso: string) => formatBusinessDate(iso, 'short');
  return [
    {
      label: 'Placed',
      value: `${formatMoney(term.principal, term.currencyCode)} on ${day(term.placedOn)}`,
    },
    ...(term.months === null ? [] : [{ label: 'For', value: monthsText(term.months) }]),
    { label: 'Rate', value: `${rateText(term.ratePercent)}, fixed when it was placed` },
    ...(term.calledOn === null ? [] : [{ label: 'Asked back', value: day(term.calledOn) }]),
    {
      label: 'Ends on',
      value:
        term.endsOn === null
          ? `${daysText(term.noticeDays ?? 0)} after the member asks for it`
          : day(term.endsOn),
    },
    { label: 'At the end', value: atTheEnd(term, target) },
    { label: 'If it ends early', value: earlyText(term) },
  ];
}

/** Why an early ending would be refused now, or `null`. */
export function endingProblem({ interestBehind, taxPercent }: EarlyEnding): string | null {
  if (interestBehind) {
    return 'The interest up to yesterday isn’t worked out yet, so the deposit can’t be ended now. Try again in a few minutes.';
  }
  return taxPercent === null
    ? 'The law set for your institution doesn’t say yet what tax to take from interest, so the deposit can’t be ended early. A platform administrator adds it.'
    : null;
}

/** What the member would get, line by line. */
export function endingItems(ending: EarlyEnding): { label: string; value: string }[] {
  const money = (amount: string) => formatMoney(amount, ending.currencyCode);
  const taken = (amount: string) =>
    isPositiveAmount(amount) ? `− ${money(amount)}` : money(amount);
  return [
    { label: 'The money placed', value: money(ending.principal) },
    { label: 'Interest so far', value: money(ending.interest) },
    { label: 'Lost by ending early', value: taken(ending.lost) },
    ...(ending.taxPercent === null || ending.tax === null
      ? []
      : [
          {
            label: `Tax on the rest, ${percent(ending.taxPercent)}`,
            value: taken(ending.tax),
          },
        ]),
    ...(ending.staysInAccount === null
      ? []
      : [{ label: 'Stays in the account', value: money(ending.staysInAccount) }]),
  ];
}
