import { z } from 'zod';
import { compareAmounts } from '@/lib/accounting/money';
import { toWireDate } from '@/lib/accounting/wire-date';
import { UUID_PATTERN } from '@/lib/api/wire';
import { cashAmount, cashAmountProblem, REASON_MAX } from '../transfers/transfer-form';
import type { MovementEnd } from './movement-contract';

/** What asking to move money takes, read by the form and by its Server Action. */

export const REFERENCE_MAX = 100;

/** An end as one value of a picker, such as `VAULT:<id>`. */
export const endValue = ({ kind, id }: MovementEnd): string => `${kind}:${id}`;

export function endOfValue(value: string): MovementEnd | null {
  const [kind, id, ...rest] = value.split(':');
  if ((kind !== 'VAULT' && kind !== 'ACCOUNT') || rest.length > 0) return null;
  return id !== undefined && UUID_PATTERN.test(id) ? { kind, id } : null;
}

const end = (missing: string) =>
  z.string().refine((value) => endOfValue(value) !== null, { error: missing });

/** `held` is what each vault holds by its value, where the page knows it; `today` is `yyyy-mm-dd`. */
export const movementFormSchema = (
  currencyCode: string,
  { held = {}, today }: { held?: Readonly<Record<string, string>>; today?: string } = {},
) =>
  z
    .object({
      from: end('Choose where the money leaves.'),
      to: end('Choose where the money goes.'),
      amount: cashAmount(currencyCode),
      expectedOn: z.iso.date({ error: 'Enter the day it should arrive.', abort: true }),
      reason: z.string().trim().max(REASON_MAX, `Keep the reason to ${REASON_MAX} characters.`),
    })
    .superRefine(({ from, to, amount, expectedOn }, context) => {
      const refuse = (path: string, message: string) => {
        context.addIssue({ code: 'custom', path: [path], message });
      };
      if (from !== '' && from === to) refuse('to', 'Choose another place than it leaves from.');
      else if (endOfValue(from)?.kind === 'VAULT' && endOfValue(to)?.kind === 'VAULT') {
        refuse('to', 'Cash between two vaults is sent from My till.');
      }
      if (today !== undefined && expectedOn < today) refuse('expectedOn', 'This day has passed.');
      const holds = held[from];
      if (
        holds !== undefined &&
        cashAmountProblem(amount, currencyCode) === null &&
        compareAmounts(amount, holds) > 0
      ) {
        refuse('amount', 'The vault holds less than this.');
      }
    });
export type MovementFormValues = z.output<ReturnType<typeof movementFormSchema>>;

export function movementBody({ from, to, amount, expectedOn, reason }: MovementFormValues) {
  const leaves = endOfValue(from);
  const arrives = endOfValue(to);
  const id = (place: MovementEnd | null, kind: MovementEnd['kind']) =>
    place?.kind === kind ? place.id : null;
  return {
    from_till_id: id(leaves, 'VAULT'),
    from_settlement_account_id: id(leaves, 'ACCOUNT'),
    to_till_id: id(arrives, 'VAULT'),
    to_settlement_account_id: id(arrives, 'ACCOUNT'),
    amount,
    expected_on: toWireDate(expectedOn),
    reason: reason || null,
  };
}
