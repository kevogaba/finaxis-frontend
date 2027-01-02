import { z } from 'zod';
import {
  compareAmounts,
  isPositiveAmount,
  subtractAmounts,
  sumAmounts,
} from '@/lib/accounting/money';
import { toWireDate } from '@/lib/accounting/wire-date';
import { cashLimitProblem } from '../cash-limit';
import { cashAmount } from '../transfers/transfer-form';
import { OBLIGATION_TYPES, type MemberObligations } from './receipt-contract';
import { counterReference, type Payer } from './receipt-rules';

/** What taking a member's cash asks, and what it pays, read by the forms and by their Server Actions. */

export const REFERENCE_MAX = 100;
export const PAYER_MAX = 200;
const AMOUNT = /^\d+(\.\d+)?$/;

/** Who pays and how much. `asksMember` is off once the member is known. */
export const startCashSchema = (currencyCode: string, asksMember: boolean) =>
  z.object({
    memberNumber: asksMember
      ? z
          .string()
          .trim()
          .min(1, { error: "Enter the member's number.", abort: true })
          .max(100, 'Keep this to 100 characters.')
      : z.string(),
    amount: cashAmount(currencyCode),
  });
export type StartCashValues = z.output<ReturnType<typeof startCashSchema>>;

/** Everything a payment can go to, with what this one gives it: '' for nothing. */
export const splitRows = ({ obligations, plan }: MemberObligations) =>
  obligations.map(({ type, reference }) => ({
    type,
    reference,
    amount:
      plan?.parts.find((part) => part.type === type && part.reference === reference)?.amount ?? '',
  }));

const isLoan = ({ type }: { type: string }) => type === 'LOAN';

/** The loans that take more than a payment gives them, where some of it is left over, each with all it
 * would then get. */
export function earlyRepayments(read: MemberObligations) {
  const held = read.plan?.held ?? '0';
  if (!isPositiveAmount(held)) return [];
  const rows = splitRows(read);
  return read.obligations.flatMap((one, index) => {
    const split = rows[index]?.amount ?? '';
    const now = split === '' ? '0' : split;
    if (!isLoan(one) || (one.accepts !== null && compareAmounts(one.accepts, now) <= 0)) return [];
    const all = sumAmounts([now, held]);
    const amount = one.accepts !== null && compareAmounts(all, one.accepts) > 0 ? one.accepts : all;
    return [{ index, amount }];
  });
}

/** The split that gives one loan all it takes of a payment, and the rest to nothing. `null` where the
 * member doesn't owe that loan. */
export function wholeToLoan(read: MemberObligations, loanId: string, total: string) {
  const own = (one: { type: string; reference: string }) => isLoan(one) && one.reference === loanId;
  const loan = read.obligations.find(own);
  if (!loan) return null;
  const amount =
    loan.accepts !== null && compareAmounts(total, loan.accepts) > 0 ? loan.accepts : total;
  return splitRows(read).map((row) => ({ ...row, amount: own(row) ? amount : '' }));
}

/** The loans a split gives more than is due, whose payments to come it may change. */
export const loansPaidEarly = (
  { obligations }: MemberObligations,
  parts: readonly { amount: string }[],
) =>
  obligations.flatMap((one, index) => {
    const amount = parts[index]?.amount.trim() ?? '';
    return isLoan(one) && AMOUNT.test(amount) && compareAmounts(amount, one.due) > 0
      ? [{ index, loanId: one.reference, amount }]
      : [];
  });

const given = (parts: readonly { amount: string }[]): string[] =>
  parts.map(({ amount }) => amount).filter((amount) => AMOUNT.test(amount));

/** What a stated split leaves over; `null` while it gives away more than was paid. */
export function leftOver(total: string, parts: readonly { amount: string }[]): string | null {
  const amounts = given(parts);
  const left = amounts.length === 0 ? total : subtractAmounts(total, sumAmounts(amounts));
  return compareAmounts(left, '0') < 0 ? null : left;
}

const referenceText = z
  .string()
  .trim()
  .max(REFERENCE_MAX, `Keep this to ${REFERENCE_MAX} characters.`);

/** `accepts` is the most each row takes, in the order of the rows, where the page knows it. `today`
 * is set for money already in an account, which names the day it arrived and the bank's reference. */
export const paymentSchema = (
  currencyCode: string,
  total: string,
  accepts: readonly (string | null)[] = [],
  today?: string,
) =>
  z
    .object({
      reference:
        today === undefined
          ? referenceText
          : referenceText.min(1, 'Enter the reference the bank or provider gave.'),
      arrivedOn:
        today === undefined
          ? z.string()
          : z.iso
              .date({ error: 'Enter the day the money arrived.' })
              .refine((day) => day <= today, "This is after today's business date."),
      payer: z.string().trim().max(PAYER_MAX, `Keep this to ${PAYER_MAX} characters.`),
      /** Whether somebody says what the money pays, instead of the by-laws. */
      changed: z.boolean(),
      parts: z.array(
        z.object({
          type: z.enum(OBLIGATION_TYPES),
          reference: z.string().min(1).max(200),
          amount: z.string().trim(),
        }),
      ),
    })
    .superRefine(({ changed, parts }, context) => {
      if (!changed) return;
      const refuse = (index: number, message: string) => {
        context.addIssue({ code: 'custom', path: ['parts', index, 'amount'], message });
      };
      const problems = parts.map(({ amount }, index) => {
        if (amount === '') return null;
        const problem = cashLimitProblem(amount, currencyCode);
        const most = accepts[index] ?? null;
        if (problem !== null || most === null || compareAmounts(amount, most) <= 0) return problem;
        return 'This takes less than that now.';
      });
      problems.forEach((problem, index) => {
        if (problem !== null) refuse(index, problem);
      });
      if (problems.every((problem) => problem === null) && leftOver(total, parts) === null) {
        const last = parts.findLastIndex(({ amount }) => amount !== '');
        refuse(last, 'This gives away more than there is.');
      }
    });
export type PaymentValues = z.output<ReturnType<typeof paymentSchema>>;

/** What a payment pays, as somebody states it; nothing where the by-laws decide. */
function statedSplit(total: string, { changed, parts: rows }: PaymentValues) {
  if (!changed) return {};
  const parts = rows.filter(({ amount }) => /[1-9]/.test(amount));
  return { split: { parts, held: leftOver(total, parts) ?? '0' } };
}

export const takeCashBody = (
  memberId: string,
  total: string,
  values: PaymentValues,
  idempotencyKey: string,
  approvalId?: string,
) => ({
  member_id: memberId,
  amount: total,
  reference: values.reference || counterReference(idempotencyKey),
  payer_reference: values.payer || null,
  ...statedSplit(total, values),
  ...(approvalId !== undefined && { teller_approval_id: approvalId }),
});

/** Money already in an account. Neither id is sent for money nobody is known to own. */
export const receiveBody = (
  accountId: string,
  payer: Payer,
  total: string,
  values: PaymentValues,
) => ({
  settlement_account_id: accountId,
  ...(payer.from === 'member' && { member_id: payer.id, ...statedSplit(total, values) }),
  ...(payer.from === 'employer' && { employer_id: payer.id }),
  amount: total,
  reference: values.reference,
  value_date: toWireDate(values.arrivedOn),
  payer_reference: values.payer || null,
});
