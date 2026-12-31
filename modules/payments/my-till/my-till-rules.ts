import { canActAtBranch, type PermissionHolder } from '@/auth/permissions';
import { compareAmounts } from '@/lib/accounting/money';
import { TILL_SESSION_OPERATE } from '../payments-permissions';
import type { HeldTill, MovementType, MyTill } from '../tills/till-contract';

export const MY_TILL_PATH = '/payments/till';
export const COUNT_PATH = `${MY_TILL_PATH}/count`;

/** Why the holder can't work on their till now, or `null` when they can: at All branches a person whose
 * role is for some branches alone holds nothing. */
export function branchRefusal(
  holder: PermissionHolder,
  { branchId }: Pick<HeldTill['till'], 'branchId'>,
  branchName: string,
): string | null {
  return canActAtBranch(holder, TILL_SESSION_OPERATE, branchId)
    ? null
    : `Select ${branchName} at the top of the page to work on this till.`;
}

export type DayAct = 'take' | 'pay' | 'savings' | 'send' | 'count' | 'resume' | 'close';

const holdsCash = ({ till }: HeldTill) => compareAmounts(till.cashBalance, '0') > 0;

/**
 * What the holder of a till can do next, the first being the next step, and what the page says of it.
 * A teller's till closes empty: its cash goes to the vault after the count. A vault closes holding
 * what was counted. A day of an earlier date can be counted and closed, but takes no more cash.
 */
export function dayActs(
  held: HeldTill,
  businessDate: string | null,
  /** Whether cash of this till is on its way out, asked for and not received yet. */
  cashOnItsWay: boolean,
): { acts: DayAct[]; note?: string } {
  const { till, session } = held;
  const today = session.businessDate === businessDate;
  const again: DayAct[] = today && session.differenceStatus !== 'APPROVED' ? ['resume'] : [];
  if (session.status === 'CLOSED') return { acts: [] };
  if (session.status === 'OPEN') {
    if (!today) {
      return {
        acts: ['count', ...(holdsCash(held) ? (['send'] as const) : [])],
        note: 'This day is over. Count the till and close it before you open another.',
      };
    }
    const pays: DayAct[] = till.kind === 'TILL' && holdsCash(held) ? ['pay', 'savings'] : [];
    if (till.overLimit) {
      return {
        acts: ['send', ...pays, 'count'],
        note: 'The till holds more than it may. It takes no more cash until some went to the vault.',
      };
    }
    const takes: DayAct[] = till.kind === 'TILL' ? ['take'] : [];
    return { acts: [...takes, ...pays, ...(holdsCash(held) ? (['send'] as const) : []), 'count'] };
  }
  if (session.differenceStatus === 'PENDING') {
    return {
      acts: again,
      note:
        again.length > 0
          ? 'A supervisor decides on the difference. You can count again until then.'
          : 'A supervisor decides on the difference before you can close.',
    };
  }
  if (till.kind === 'TILL' && holdsCash(held)) {
    return cashOnItsWay
      ? {
          acts: again,
          note: 'The cash you sent is on its way. Close the till once it was received.',
        }
      : { acts: ['send', ...again], note: 'Next, send all the cash to the vault. Then close.' };
  }
  return { acts: ['close', ...again], note: 'The till is counted. Close it to end your day.' };
}

export interface Figure {
  id: string;
  label: string;
  amount: string;
  caption: string;
}

const counted = (count: number, one: string, many: string) =>
  `${String(count)} ${count === 1 ? one : many}`;

/** The day in four figures: what is in the till, what members paid and were paid, and cash from other
 * tills and accounts. Undone receipts are taken off what came in. */
export function dayFigures(
  { till }: HeldTill,
  totals: MyTill['totals'],
  format: (amount: string) => string,
  sum: (values: readonly string[]) => string,
): Figure[] {
  const of = (...types: MovementType[]) => {
    const rows = totals.filter(({ type }) => types.includes(type));
    return {
      amount: rows.length === 0 ? '0' : sum(rows.map(({ amount }) => amount)),
      count: rows.reduce((total, { count }) => total + count, 0),
    };
  };
  const unsigned = (amount: string) => amount.replace(/^-/, '');
  const receipts = of('RECEIPT', 'REVERSAL');
  const undone = of('REVERSAL').count;
  const payouts = of('PAYOUT');
  const inward = of('TRANSFER_IN');
  const outward = of('TRANSFER_OUT');
  return [
    {
      id: 'cash',
      label: till.kind === 'VAULT' ? 'Cash in the vault' : 'Cash in the till',
      amount: format(till.cashBalance),
      caption: till.cashLimit === null ? 'No limit' : `Limit ${format(till.cashLimit)}`,
    },
    {
      id: 'in',
      label: 'Taken from members',
      amount: format(receipts.amount),
      caption: `${counted(receipts.count - undone, 'receipt', 'receipts')}${
        undone > 0 ? `, ${String(undone)} undone` : ''
      }`,
    },
    {
      id: 'out',
      label: 'Paid to members',
      amount: format(unsigned(payouts.amount)),
      caption: counted(payouts.count, 'payout', 'payouts'),
    },
    {
      id: 'moved',
      label: 'Received and sent',
      amount: `${format(inward.amount)} in`,
      caption: `${format(unsigned(outward.amount))} sent away`,
    },
  ];
}
