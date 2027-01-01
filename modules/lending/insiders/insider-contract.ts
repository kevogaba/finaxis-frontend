import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import { decisionSchema } from '../lending-decision';

/** Who the law calls an insider of the society (platform #606, `LoanInsiderController`). */

export const CAPACITIES = ['BOARD', 'COMMITTEE', 'MANAGER', 'EMPLOYEE', 'RELATED'] as const;
export type Capacity = (typeof CAPACITIES)[number];
export const RELATIONSHIPS = ['SPOUSE', 'CHILD', 'PARENT', 'SIBLING', 'BUSINESS', 'OTHER'] as const;
export type Relationship = (typeof RELATIONSHIPS)[number];

/** When an entry stops counting: asked by one person, and in force once another agreed. */
const endSchema = z
  .object({
    ends_on: businessDateSchema,
    proposed_by: uuidSchema,
    proposed_at: instantSchema,
    agreed_by: uuidSchema.nullable(),
  })
  .transform((end) => ({
    endsOn: end.ends_on,
    proposedBy: end.proposed_by,
    proposedAt: end.proposed_at,
    agreedBy: end.agreed_by,
  }));

export const insiderSchema = z
  .object({
    id: uuidSchema,
    member_id: uuidSchema,
    capacity: z.enum(CAPACITIES),
    related_to_member_id: uuidSchema.nullable(),
    relationship: z.enum(RELATIONSHIPS).nullable(),
    user_account_id: uuidSchema.nullable(),
    effective_from: businessDateSchema,
    end: endSchema.nullable(),
    decision: decisionSchema,
  })
  .transform((insider) => ({
    id: insider.id,
    memberId: insider.member_id,
    capacity: insider.capacity,
    relatedToId: insider.related_to_member_id,
    relationship: insider.relationship,
    userId: insider.user_account_id,
    effectiveFrom: insider.effective_from,
    end: insider.end,
    ...insider.decision,
  }));
export type Insider = z.output<typeof insiderSchema>;
export const insiderPageSchema = pageSchema(insiderSchema);
