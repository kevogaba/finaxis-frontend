import { z } from 'zod';
import { toWireDate } from '@/lib/accounting/wire-date';
import { isoToBusinessDate } from '@/lib/business-date';
import { uuidSchema } from '@/lib/api/wire';

/**
 * The request and decision rules (`POST .../regulatory-bindings`, `.../approve`, `.../reject`, ADR
 * 0060 W3). Client-safe: the form and the Server Action read the same schemas. A reason is 1 to 500
 * code points that are not only whitespace, as the platform counts them.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const REASON_MAX = 500;

/** A rejection's reason: 1 to 500 code points, trimmed, not only whitespace. */
export const bindingReasonSchema = z
  .string()
  .trim()
  .min(1, 'Give a reason for rejecting.')
  .refine(
    (value) => Array.from(value).length <= REASON_MAX,
    'Keep the reason to 500 characters or fewer.',
  );

/**
 * The request form. A bound institution's change takes a start date; an unbound one's initial
 * binding takes none (it starts on the business date at approval).
 */
export function requestFormSchema(bound: boolean) {
  return z
    .object({
      packCode: z.string().min(1, 'Choose a regulatory pack.'),
      effectiveFrom: z.string(),
    })
    .superRefine((values, context) => {
      const { effectiveFrom } = values;
      if (!bound) {
        if (effectiveFrom !== '') {
          context.addIssue({
            code: 'custom',
            path: ['effectiveFrom'],
            message:
              'An institution without a pack takes its first pack at approval. Leave the date empty.',
          });
        }
        return;
      }
      if (effectiveFrom === '' || !ISO_DATE.test(effectiveFrom)) {
        context.addIssue({
          code: 'custom',
          path: ['effectiveFrom'],
          message: 'Choose the date the change takes effect.',
        });
      } else if (isoToBusinessDate(effectiveFrom) === null) {
        context.addIssue({
          code: 'custom',
          path: ['effectiveFrom'],
          message: 'Choose a real date.',
        });
      }
    });
}

export type RequestFormValues = z.infer<ReturnType<typeof requestFormSchema>>;

/** The Server Action's input: the form plus the minted idempotency key and the institution. */
export const bindingRequestSchema = z.object({
  idempotencyKey: z.uuid(),
  tenantId: uuidSchema,
  packCode: z.string().min(1, 'Choose a regulatory pack.'),
  effectiveFrom: z.string(),
});

/** The wire body: the pack's code, and the start `dd-MM-yyyy` only when one was given. */
export function requestBody(values: { packCode: string; effectiveFrom: string }) {
  return {
    regulatory_pack_code: values.packCode,
    ...(values.effectiveFrom === '' ? {} : { effective_from: toWireDate(values.effectiveFrom) }),
  };
}

/** A decision on one binding of one institution. */
export const bindingDecisionSchema = z.object({
  idempotencyKey: z.uuid(),
  tenantId: uuidSchema,
  bindingId: uuidSchema,
});

export const bindingRejectionSchema = bindingDecisionSchema.extend({
  reason: bindingReasonSchema,
});
