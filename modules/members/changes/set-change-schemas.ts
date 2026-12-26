import { z } from 'zod';
import { uuidSchema } from '@/lib/api/wire';
import { identifierProblems } from '../applications/identity-schema';

/** A change to one entry of a set. The others stay by their id, so nothing hidden is typed again. */
export const identifierChangeSchema = z
  .object({ type: z.string(), value: z.string().trim(), expiresOn: z.string() })
  .superRefine(({ type, value, expiresOn }, context) => {
    const found = identifierProblems(type, value, expiresOn);
    if (value === '') found.value = 'Enter the number or contact.';
    for (const field of ['value', 'expiresOn'] as const) {
      const message = found[field];
      if (message) context.addIssue({ code: 'custom', path: [field], message });
    }
  });
export type IdentifierChangeValues = z.infer<typeof identifierChangeSchema>;

/** An entry taken off. */
export const identifierRemovalSchema = z.object({ type: z.string() });
export const removalSchema = z.object({});

const flag = z
  .literal('1')
  .optional()
  .transform((sent) => sent === '1');

/** The rest of what such a form sends; its values are checked by the schemas above. */
export const setChangeInput = z.object({
  idempotencyKey: z.uuid(),
  memberId: uuidSchema,
  rowVersion: z.coerce.number().int().min(0),
  entryId: uuidSchema.optional(),
  removes: flag,
  /** Whether the nominees' shares are on the page. */
  shares: flag,
});
