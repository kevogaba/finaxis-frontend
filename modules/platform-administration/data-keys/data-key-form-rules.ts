import { z } from 'zod';
import { uuidSchema } from '@/lib/api/wire';

/**
 * The rotation request (`POST .../data-keys/rotate`, ADR 0060 W6). Client-safe: the dialog and the
 * Server Action read the same schema. The reason is 1 to 500 UTF-16 units that are not only
 * whitespace: the platform's DTO bounds it in UTF-16, which is the stricter count, so a longer reason
 * is refused here before it is sent.
 */
export const DATA_KEY_REASON_MAX = 500;

export const dataKeyReasonSchema = z
  .string()
  .trim()
  .min(1, 'Give a reason for rotating the key.')
  // zod's own `max` counts code points; the platform's bound is UTF-16 units, so count `length`.
  .refine(
    (value) => value.length <= DATA_KEY_REASON_MAX,
    'Keep the reason to 500 characters or fewer.',
  );

export const rotateRequestSchema = z.object({
  idempotencyKey: z.uuid(),
  tenantId: uuidSchema,
  reason: dataKeyReasonSchema,
});
