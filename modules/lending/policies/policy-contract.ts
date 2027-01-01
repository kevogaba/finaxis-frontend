import { z } from 'zod';

import { businessDateSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import { decisionSchema } from '../lending-decision';

/** Who decides on which loans (platform #606, `LoanApprovalPolicyController`). */

export const STAGE_TYPES = ['RECOMMENDATION', 'APPROVAL', 'COMMITTEE', 'BOARD'] as const;
export type StageType = (typeof STAGE_TYPES)[number];
export const FLAGS = ['INSIDER', 'NEW_MEMBER', 'TOP_UP', 'RESTRUCTURE', 'OVER_MULTIPLE'] as const;
export type Flag = (typeof FLAGS)[number];
export const SCOPES = ['BRANCH', 'TENANT'] as const;
export type Scope = (typeof SCOPES)[number];
export const REJECTIONS = ['ANY_REJECTS', 'MAJORITY'] as const;
export type Rejection = (typeof REJECTIONS)[number];

const stageSchema = z
  .object({
    sequence: z.number().int(),
    stage_type: z.enum(STAGE_TYPES),
    band_from: z.string(),
    band_to: z.string().nullable(),
    flags: z.array(z.enum(FLAGS)),
    scope: z.enum(SCOPES),
    quorum: z.number().int(),
    rejection_rule: z.enum(REJECTIONS),
    may_override_appraisal: z.boolean(),
  })
  .transform((stage) => ({
    sequence: stage.sequence,
    type: stage.stage_type,
    above: stage.band_from,
    upTo: stage.band_to,
    flags: stage.flags,
    scope: stage.scope,
    quorum: stage.quorum,
    rejection: stage.rejection_rule,
    override: stage.may_override_appraisal,
  }));
export type Stage = z.output<typeof stageSchema>;

export const policySchema = z
  .object({
    id: uuidSchema,
    code: z.string(),
    name: z.string(),
    version_number: z.number().int(),
    effective_from: businessDateSchema,
    effective_to: businessDateSchema.nullable(),
    currency_code: z.string().regex(/^[A-Z]{3}$/),
    stages: z.array(stageSchema),
    decision: decisionSchema,
  })
  .transform((policy) => ({
    id: policy.id,
    code: policy.code,
    name: policy.name,
    versionNumber: policy.version_number,
    effectiveFrom: policy.effective_from,
    effectiveTo: policy.effective_to,
    currencyCode: policy.currency_code,
    stages: policy.stages,
    ...policy.decision,
  }));
export type Policy = z.output<typeof policySchema>;
export const policyPageSchema = pageSchema(policySchema);

/** The stages one loan goes through, in order. */
export const policyRouteSchema = z.object({
  currency_code: z.string(),
  stages: z.array(stageSchema),
});
