import { z } from 'zod';
import { pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * One regulatory pack in the platform's pack list (`GET /api/v1/platform/regulatory-packs`). The
 * wizard reads only the fields below; the pack's version and parameters stay with the platform.
 */
export const regulatoryPackSchema = z
  .object({
    id: uuidSchema,
    pack_code: z.string(),
    market_code: z.string(),
    name: z.string(),
    status: z.string(),
  })
  .transform((pack) => ({
    id: pack.id,
    packCode: pack.pack_code,
    marketCode: pack.market_code,
    name: pack.name,
    status: pack.status,
  }));

export type RegulatoryPack = z.output<typeof regulatoryPackSchema>;

export const regulatoryPackPageSchema = pageSchema(regulatoryPackSchema);

/** A picker option: the pack's code is the value, its name and code the label. */
export interface PackOption {
  value: string;
  label: string;
}
