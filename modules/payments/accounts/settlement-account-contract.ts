import { z } from 'zod';
import { instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * The bank accounts, mobile money floats and cheque clearing accounts that money moves through
 * (`/api/v1/tenant/settlement-accounts`, platform #568, ADR 0067 M2 and M3). The account number comes
 * masked, whoever reads it. A code is never used again, not even after its account is closed.
 */

export const ACCOUNT_KINDS = ['BANK', 'MOBILE_MONEY_FLOAT', 'CHEQUE_CLEARING'] as const;
export type AccountKind = (typeof ACCOUNT_KINDS)[number];

export const ACCOUNT_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'CLOSED'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

const amountSchema = z.string().regex(/^\d+(\.\d+)?$/);

export const settlementAccountSchema = z
  .object({
    id: uuidSchema,
    code: z.string(),
    name: z.string(),
    kind: z.enum(ACCOUNT_KINDS),
    status: z.enum(ACCOUNT_STATUSES),
    branch_id: uuidSchema,
    currency_code: z.string(),
    mapping_set_id: uuidSchema,
    gl_account_id: uuidSchema,
    provider_code: z.string().nullable(),
    account_number_masked: z.string().nullable(),
    statement_profile_id: uuidSchema.nullable(),
    payout_profile_id: uuidSchema.nullable(),
    statement_expected: z.boolean(),
    float_minimum: amountSchema.nullable(),
    float_maximum: amountSchema.nullable(),
    proposed_by: uuidSchema,
    proposed_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
    self_approved: z.boolean(),
    closed_by: uuidSchema.nullable(),
    closed_at: instantSchema.nullable(),
    row_version: z.number().int(),
  })
  .transform((account) => ({
    id: account.id,
    code: account.code,
    name: account.name,
    kind: account.kind,
    status: account.status,
    branchId: account.branch_id,
    currencyCode: account.currency_code,
    mappingSetId: account.mapping_set_id,
    glAccountId: account.gl_account_id,
    providerCode: account.provider_code,
    accountNumberMasked: account.account_number_masked,
    statementLayoutId: account.statement_profile_id,
    payoutLayoutId: account.payout_profile_id,
    statementExpected: account.statement_expected,
    floatMinimum: account.float_minimum,
    floatMaximum: account.float_maximum,
    proposedBy: account.proposed_by,
    proposedAt: account.proposed_at,
    decidedBy: account.decided_by,
    decidedAt: account.decided_at,
    decisionReason: account.decision_reason,
    selfApproved: account.self_approved,
    closedBy: account.closed_by,
    closedAt: account.closed_at,
    rowVersion: account.row_version,
  }));

export type SettlementAccount = z.output<typeof settlementAccountSchema>;

export const settlementAccountPageSchema = pageSchema(settlementAccountSchema);

/** What the ledger says is on an approved account, against what it should keep. */
export const accountBalanceSchema = z
  .object({
    balance: z.string().regex(/^-?\d+(\.\d+)?$/),
    currency_code: z.string(),
    position: z.enum(['BELOW', 'WITHIN', 'ABOVE']),
  })
  .transform(({ balance, currency_code, position }) => ({
    balance,
    currencyCode: currency_code,
    position,
  }));
export type AccountBalance = z.output<typeof accountBalanceSchema>;
