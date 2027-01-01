import { z } from 'zod';
import { compareAmounts } from '@/lib/accounting/money';
import { toWireDate } from '@/lib/accounting/wire-date';
import { uuidSchema } from '@/lib/api/wire';
import { OFFSET_KINDS } from '@/modules/shares/requests/request-contract';
import { formatMoney } from '../products/loan-product-rules';
import { amountProblem } from '../products/loan-product-schemas';
import { PAYERS, type Payer } from './offset-rules';

export const OFFSET_REASON_MAX = 500;
export const OFFICERS_MAX = 20;

const PAYING = /^([a-z]+):(.+)$/;
/** An account on the form: its kind and its id in one value, because one list offers every kind. */
export const payingValue = (payer: Payer, id: string) => `${payer}:${id}`;
export function payingOf(value: string): { payer: Payer; id: string } | null {
  const [, kind, id] = PAYING.exec(value) ?? [];
  const payer = PAYERS.find((one) => one === kind);
  return payer !== undefined && uuidSchema.safeParse(id).success && id !== undefined
    ? { payer, id }
    : null;
}

interface Known {
  /** The most of each account, by its value on the form. */
  most?: Readonly<Record<string, string>>;
  /** The business date, ISO. */
  today?: string;
}

/** What somebody asks for, read by the form and by its Server Action. The form also knows the most of
 * each account and the business date, which the platform checks again. */
export const offsetFormSchema = (currencyCode: string, { most = {}, today }: Known = {}) =>
  z
    .object({
      account: z
        .string()
        .refine((value): boolean => payingOf(value) !== null, 'Choose what pays the loan.'),
      amount: z.string().trim(),
      noticeGivenOn: z.iso.date('Enter the day the member was told.'),
      grounds: z.enum([...OFFSET_KINDS, '']),
      officers: z
        .array(z.object({ id: uuidSchema, name: z.string() }))
        .max(OFFICERS_MAX, `Name at most ${OFFICERS_MAX} officers.`),
      reason: z
        .string()
        .trim()
        .min(1, 'Say why the loan is paid this way.')
        .max(OFFSET_REASON_MAX, `Keep this to ${OFFSET_REASON_MAX} characters.`),
    })
    .superRefine(({ account, amount, noticeGivenOn, grounds, officers }, context) => {
      const report = (path: string, message: string) => {
        context.addIssue({ code: 'custom', path: [path], message });
      };
      const limit = most[account];
      const problem =
        amountProblem(amount, currencyCode) ??
        (limit !== undefined && compareAmounts(amount, limit) > 0
          ? `At most ${formatMoney(limit, currencyCode)} can be used.`
          : null);
      if (problem !== null) report('amount', problem);
      if (today !== undefined && noticeGivenOn > today) {
        report('noticeGivenOn', 'Enter a day that is not after the business date.');
      }
      if (payingOf(account)?.payer !== 'shares') return;
      if (grounds === '') report('grounds', 'Choose why shares can be used.');
      if (officers.length === 0) report('officers', 'Name at least one officer.');
    });
export type OffsetFormValues = z.output<ReturnType<typeof offsetFormSchema>>;

/** What the platform is asked. Grounds and officers belong to shares alone. */
export function offsetBody(values: OffsetFormValues, { payer, id }: { payer: Payer; id: string }) {
  return {
    payer: payer === 'shares' ? 'SHARES' : 'DEPOSITS',
    account_id: id,
    amount: values.amount,
    notice_given_on: toWireDate(values.noticeGivenOn),
    reason: values.reason,
    ...(payer === 'shares' && {
      share_offset_kind: values.grounds,
      approving_officers: values.officers.map((officer) => officer.id),
    }),
  };
}
