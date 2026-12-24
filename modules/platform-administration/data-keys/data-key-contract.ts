import { z } from 'zod';
import { instantSchema, pageSchema } from '@/lib/api/wire';

/**
 * A tenant's data-key versions (`GET /api/v1/platform/tenants/{tenant_id}/data-keys`, platform #505,
 * ADR 0060 W6). Snake_case on the wire, camelCase for the pages. A version names its number, status
 * and key-encryption key reference only; no key material is ever on the wire.
 */
export const DATA_KEY_STATUSES = ['ACTIVE', 'DECRYPT_ONLY', 'DESTROYED'] as const;

export type DataKeyStatus = (typeof DATA_KEY_STATUSES)[number];

export const dataKeyVersionSchema = z
  .object({
    version: z.number().int().positive(),
    status: z.enum(DATA_KEY_STATUSES),
    algorithm: z.string(),
    kek_reference: z.string(),
    activated_at: instantSchema,
    retired_at: instantSchema.nullable(),
    destroyed_at: instantSchema.nullable(),
    ciphertext_count: z.number().int().nonnegative(),
  })
  .transform((version) => ({
    version: version.version,
    status: version.status,
    algorithm: version.algorithm,
    kekReference: version.kek_reference,
    activatedAt: version.activated_at,
    retiredAt: version.retired_at,
    destroyedAt: version.destroyed_at,
    ciphertextCount: version.ciphertext_count,
  }));

export type DataKeyVersion = z.output<typeof dataKeyVersionSchema>;

export const dataKeyPageSchema = pageSchema(dataKeyVersionSchema);

/** The rotation answer (`POST .../data-keys/rotate`): the new version and the one it retired. */
export const dataKeyRotationSchema = z
  .object({ version: z.number().int().positive(), previous_version: z.number().int().positive() })
  .transform((rotation) => ({
    version: rotation.version,
    previousVersion: rotation.previous_version,
  }));

/**
 * One re-wrap batch (`POST /api/v1/platform/data-keys/kek-rewrap`): the keys it moved to the current
 * key-encryption key, and the live keys of every institution still under another one.
 */
export const kekRewrapSchema = z.object({
  rewrapped: z.number().int().nonnegative(),
  remaining: z.number().int().nonnegative(),
});

export type KekRewrapOutcome = z.output<typeof kekRewrapSchema>;
