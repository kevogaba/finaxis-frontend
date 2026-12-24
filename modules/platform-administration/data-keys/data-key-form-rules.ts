import { z } from 'zod';
import { uuidSchema } from '@/lib/api/wire';

/**
 * The data-key requests: rotate, destroy a version and re-wrap (ADR 0060 W6). Client-safe: the dialog and the
 * Server Action read the same schema. The reason is 1 to 500 UTF-16 units that are not only
 * whitespace: the platform's DTO bounds it in UTF-16, which is the stricter count, so a longer reason
 * is refused here before it is sent.
 */
export const DATA_KEY_REASON_MAX = 500;

export const dataKeyReasonSchema = z
  .string()
  .trim()
  .min(1, 'Give a reason.')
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

/** A destroy can't be undone, so the version number is typed again and must be the version's own. */
export const destroyRequestSchema = z
  .object({
    idempotencyKey: z.uuid(),
    tenantId: uuidSchema,
    version: z.string().regex(/^[1-9]\d*$/),
    confirmation: z.string().trim(),
    reason: dataKeyReasonSchema,
  })
  .refine((input) => input.confirmation === input.version, {
    path: ['confirmation'],
    error: 'Type the version number exactly as shown.',
  });

export const rewrapRequestSchema = z.object({
  idempotencyKey: z.uuid(),
  reason: dataKeyReasonSchema,
});
