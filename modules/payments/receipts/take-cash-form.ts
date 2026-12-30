import { z } from 'zod';
import { compareAmounts, subtractAmounts, sumAmounts } from '@/lib/accounting/money';
import { cashLimitProblem } from '../cash-limit';
import { cashAmount } from '../transfers/transfer-form';
import { OBLIGATION_TYPES, type MemberObligations } from './receipt-contract';
import { counterReference } from './receipt-rules';

/** What taking a member's cash asks, read by the forms and by their Server Actions. */

export const SLIP_NUMBER_MAX = 100;
export const PAYER_MAX = 200;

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

const given = (parts: readonly { amount: string }[]): string[] =>
  parts.map(({ amount }) => amount).filter((amount) => /^\d+(\.\d+)?$/.test(amount));

/** What a stated split leaves over; `null` while it gives away more than was paid. */
export function leftOver(total: string, parts: readonly { amount: string }[]): string | null {
  const amounts = given(parts);
  const left = amounts.length === 0 ? total : subtractAmounts(total, sumAmounts(amounts));
  return compareAmounts(left, '0') < 0 ? null : left;
}

/** `accepts` is the most each row takes, in the order of the rows, where the page knows it. */
export const takeCashSchema = (
  currencyCode: string,
  total: string,
  accepts: readonly (string | null)[] = [],
) =>
  z
    .object({
      slipNumber: z
        .string()
        .trim()
        .max(SLIP_NUMBER_MAX, `Keep this to ${SLIP_NUMBER_MAX} characters.`),
      payer: z.string().trim().max(PAYER_MAX, `Keep this to ${PAYER_MAX} characters.`),
      /** Whether the teller says what the money pays, instead of the by-laws. */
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
        refuse(last, 'This gives away more than the member paid.');
      }
    });
export type TakeCashValues = z.output<ReturnType<typeof takeCashSchema>>;

export function takeCashBody(
  memberId: string,
  total: string,
  values: TakeCashValues,
  idempotencyKey: string,
) {
  const parts = values.parts.filter(({ amount }) => /[1-9]/.test(amount));
  return {
    member_id: memberId,
    amount: total,
    reference: values.slipNumber || counterReference(idempotencyKey),
    payer_reference: values.payer || null,
    ...(values.changed && { split: { parts, held: leftOver(total, parts) ?? '0' } }),
  };
}
