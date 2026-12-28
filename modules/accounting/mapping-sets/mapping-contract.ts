import { z } from 'zod';
import { instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/** Wire shapes for account mapping sets (completion contract, section 9). Statuses and roles are open
 * strings: a value the platform adds parses and displays as `Unknown (VALUE)`. */
export const mappingSetSchema = z
  .object({
    id: uuidSchema,
    code: z.string(),
    name: z.string(),
    description: z.string().nullable(),
    status: z.string(),
    status_reason: z.string().nullable(),
    created_by: uuidSchema,
    submitted_by: uuidSchema.nullable(),
    submitted_at: instantSchema.nullable(),
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    retired_by: uuidSchema.nullable(),
    retired_at: instantSchema.nullable(),
    row_version: z.number().int(),
  })
  .transform((set) => ({
    id: set.id,
    code: set.code,
    name: set.name,
    description: set.description,
    status: set.status,
    statusReason: set.status_reason,
    createdBy: set.created_by,
    submittedBy: set.submitted_by,
    submittedAt: set.submitted_at,
    decidedBy: set.decided_by,
    decidedAt: set.decided_at,
    retiredBy: set.retired_by,
    retiredAt: set.retired_at,
    rowVersion: set.row_version,
  }));

export type MappingSet = z.output<typeof mappingSetSchema>;

export const mappingSetPageSchema = pageSchema(mappingSetSchema);

export const mappingSchema = z
  .object({
    account_role: z.string(),
    account_id: uuidSchema,
    account_code: z.string(),
    account_name: z.string(),
  })
  .transform((mapping) => ({
    role: mapping.account_role,
    accountId: mapping.account_id,
    accountCode: mapping.account_code,
    accountName: mapping.account_name,
  }));

export type Mapping = z.output<typeof mappingSchema>;

export const mappingPageSchema = pageSchema(mappingSchema);
