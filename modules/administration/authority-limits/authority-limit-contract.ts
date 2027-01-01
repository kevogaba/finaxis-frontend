import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * The tenant's authority limits (`GET /api/v1/tenant/authority-limits`, platform #508, ADR 0060
 * D10, Q11). A snake_case wire shape, transformed to the camelCase the pages read. The amount is a
 * decimal string at the platform's stored scale of six, never a number; dates are `dd-MM-yyyy`;
 * instants are ISO-8601 with their offset.
 */

export const AUTHORITY_SUBJECT_TYPES = ['ROLE', 'USER'] as const;
/** Every class the platform judges an amount for (`AuthorityOperationClass`): a class that is missing
 * here makes the whole list of limits unreadable once somebody sets one. */
export const AUTHORITY_OPERATION_CLASSES = [
  'JOURNAL_APPROVE',
  'JOURNAL_REVERSE',
  'CASH_TRANSFER',
  'TELLER_RECEIPT',
  'TELLER_PAYOUT',
  'LOAN_APPROVE',
  'LOAN_WAIVE',
] as const;
export const AUTHORITY_LIMIT_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'WITHDRAWN',
  'SUPERSEDED',
] as const;

export type AuthoritySubjectType = (typeof AUTHORITY_SUBJECT_TYPES)[number];
export type AuthorityOperationClass = (typeof AUTHORITY_OPERATION_CLASSES)[number];
export type AuthorityLimitStatus = (typeof AUTHORITY_LIMIT_STATUSES)[number];

/** A decimal string with no sign: the platform refuses a negative limit (422). */
const amountSchema = z.string().regex(/^\d+(\.\d+)?$/);

export const authorityLimitSchema = z
  .object({
    id: uuidSchema,
    subject_type: z.enum(AUTHORITY_SUBJECT_TYPES),
    role_id: uuidSchema.nullable(),
    user_id: uuidSchema.nullable(),
    operation_class: z.enum(AUTHORITY_OPERATION_CLASSES),
    currency_code: z.string().regex(/^[A-Z]{3}$/),
    max_amount: amountSchema,
    effective_from: businessDateSchema,
    effective_to: businessDateSchema.nullable(),
    status: z.enum(AUTHORITY_LIMIT_STATUSES),
    proposed_by: uuidSchema,
    proposed_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
    row_version: z.number().int(),
  })
  // A ROLE limit names its role and a USER limit its user, and never both (the platform's rule).
  .refine(
    (limit) =>
      limit.subject_type === 'ROLE'
        ? limit.role_id !== null && limit.user_id === null
        : limit.user_id !== null && limit.role_id === null,
    'The subject must name the id its type requires',
  )
  .transform((limit) => ({
    id: limit.id,
    subjectType: limit.subject_type,
    roleId: limit.role_id,
    userId: limit.user_id,
    operationClass: limit.operation_class,
    currencyCode: limit.currency_code,
    maxAmount: limit.max_amount,
    effectiveFrom: limit.effective_from,
    effectiveTo: limit.effective_to,
    status: limit.status,
    proposedBy: limit.proposed_by,
    proposedAt: limit.proposed_at,
    decidedBy: limit.decided_by,
    decidedAt: limit.decided_at,
    decisionReason: limit.decision_reason,
    rowVersion: limit.row_version,
  }));

export type AuthorityLimit = z.output<typeof authorityLimitSchema>;

export const authorityLimitPageSchema = pageSchema(authorityLimitSchema);
