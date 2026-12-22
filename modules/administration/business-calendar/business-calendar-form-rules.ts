import { z } from 'zod';
import { toWireDate } from '@/lib/accounting/wire-date';
import { isoToBusinessDate } from '@/lib/business-date';

/**
 * The propose form's rules (`POST /api/v1/tenant/business-calendar/closures`, platform #507).
 * Client-safe: the form and the Server Action read the same schema. A reason is 1 to 500 code
 * points that are not only whitespace, as the platform counts them.
 */

/** The Scope option that closes the whole institution (no `branch_id` on the wire). */
export const INSTITUTION_SCOPE = 'institution';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const REASON_MAX = 500;

/**
 * A closure's reason (propose, reject, cancel): 1 to 500 code points, trimmed, not only whitespace.
 * The platform counts code points, so a supplementary character is one, not the two UTF-16 units a
 * `maxLength` attribute would count.
 */
export const closureReasonSchema = z
  .string()
  .trim()
  .min(1, 'Give a reason for the closure.')
  .refine(
    (value) => Array.from(value).length <= REASON_MAX,
    'Keep the reason under 500 characters.',
  );

const formFields = z.object({
  scope: z.string().min(1, 'Choose the institution or a branch.'),
  closureDate: z
    .string()
    .regex(ISO_DATE, 'Choose the closure date.')
    .refine((value) => isoToBusinessDate(value) !== null, 'Choose a real date.'),
  reason: closureReasonSchema,
});

export type ClosureFormValues = z.infer<typeof formFields>;

/** The form's schema: what a user can enter, checked before the form submits. */
export const closureFormSchema = formFields;

/** The Server Action's input: the form plus the minted idempotency key. */
export const closureProposalSchema = formFields.extend({ idempotencyKey: z.uuid() });

export type ClosureProposal = z.infer<typeof closureProposalSchema>;

/** The wire body: snake_case, `branch_id` only for a branch, dates `dd-MM-yyyy`. */
export function proposalBody(values: ClosureProposal) {
  return {
    ...(values.scope === INSTITUTION_SCOPE ? {} : { branch_id: values.scope }),
    closure_date: toWireDate(values.closureDate),
    reason: values.reason,
  };
}
