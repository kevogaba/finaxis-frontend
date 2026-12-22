import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * A tenant's regulatory binding (`/api/v1/platform/tenants/{tenant_id}/regulatory-bindings`, platform
 * #513, ADR 0060 W2, W3). Snake_case on the wire, camelCase for the pages. Dates are `dd-MM-yyyy`.
 */
export const BINDING_STATUSES = [
  'PENDING_APPROVAL',
  'ACTIVE',
  'ENDED',
  'REJECTED',
  'WITHDRAWN',
] as const;

export type BindingStatus = (typeof BINDING_STATUSES)[number];

export const regulatoryBindingSchema = z
  .object({
    id: uuidSchema,
    organisation_id: uuidSchema,
    pack_id: uuidSchema.nullable(),
    regulatory_pack_code: z.string(),
    status: z.enum(BINDING_STATUSES),
    effective_from: businessDateSchema.nullable(),
    effective_to: businessDateSchema.nullable(),
    requested_by: uuidSchema,
    requested_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
  })
  .transform((binding) => ({
    id: binding.id,
    organisationId: binding.organisation_id,
    packId: binding.pack_id,
    regulatoryPackCode: binding.regulatory_pack_code,
    status: binding.status,
    effectiveFrom: binding.effective_from,
    effectiveTo: binding.effective_to,
    requestedBy: binding.requested_by,
    requestedAt: binding.requested_at,
    decidedBy: binding.decided_by,
    decidedAt: binding.decided_at,
    decisionReason: binding.decision_reason,
  }));

export type RegulatoryBinding = z.output<typeof regulatoryBindingSchema>;

export const regulatoryBindingPageSchema = pageSchema(regulatoryBindingSchema);
