import { z } from 'zod';
import { businessDateSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import { OWED } from '../transfers/transfer-rules';

/** What a member wants moved from their savings again and again (platform #597, ADR 0068 N8). */

export const INSTRUCTION_KINDS = ['FIXED_AMOUNT', 'SWEEP_ABOVE'] as const;
export type InstructionKind = (typeof INSTRUCTION_KINDS)[number];
export const INSTRUCTION_TARGETS = ['DEPOSIT_ACCOUNT', 'OBLIGATION', 'PAYOUT'] as const;
export type InstructionTarget = (typeof INSTRUCTION_TARGETS)[number];
export const FREQUENCIES = ['WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY'] as const;
export type Frequency = (typeof FREQUENCIES)[number];
export const INSTRUCTION_STATUSES = ['ACTIVE', 'PAUSED', 'ENDED'] as const;
export type InstructionStatus = (typeof INSTRUCTION_STATUSES)[number];
export const RUN_STATUSES = ['RETRYING', 'DONE', 'FAILED', 'NOTHING_DUE'] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

export const instructionSchema = z
  .object({
    id: uuidSchema,
    savings_account_id: uuidSchema,
    kind: z.enum(INSTRUCTION_KINDS),
    amount: z.string(),
    target: z.object({
      type: z.enum(INSTRUCTION_TARGETS),
      account_id: uuidSchema.nullable(),
      obligation: z.enum(OWED).nullable(),
    }),
    frequency: z.enum(FREQUENCIES),
    given_on: businessDateSchema,
    starts_on: businessDateSchema,
    ends_on: businessDateSchema.nullable(),
    next_run_on: businessDateSchema.nullable(),
    retries: z.number().int(),
    status: z.enum(INSTRUCTION_STATUSES),
  })
  .transform((instruction) => ({
    id: instruction.id,
    accountId: instruction.savings_account_id,
    kind: instruction.kind,
    /** What moves each time, or what stays in the account when all above it moves. */
    amount: instruction.amount,
    target: instruction.target.type,
    /** Another account of the member. */
    toAccountId: instruction.target.account_id,
    /** What is paid of what they owe; `null` for all of it, in the order of the by-laws. */
    owed: instruction.target.obligation,
    frequency: instruction.frequency,
    givenOn: instruction.given_on,
    startsOn: instruction.starts_on,
    endsOn: instruction.ends_on,
    /** While it runs. */
    nextOn: instruction.next_run_on,
    /** How many more days a day that failed is tried. */
    retries: instruction.retries,
    status: instruction.status,
  }));
export type Instruction = z.output<typeof instructionSchema>;
export const instructionPageSchema = pageSchema(instructionSchema);

export const instructionRunSchema = z
  .object({
    id: uuidSchema,
    due_on: businessDateSchema,
    status: z.enum(RUN_STATUSES),
    attempts: z.number().int(),
    attempted_on: businessDateSchema,
    failure_code: z.string().nullable(),
  })
  .transform((run) => ({
    id: run.id,
    dueOn: run.due_on,
    status: run.status,
    attempts: run.attempts,
    /** The last day it was tried. */
    triedOn: run.attempted_on,
    failure: run.failure_code,
  }));
export type InstructionRun = z.output<typeof instructionRunSchema>;
export const instructionRunPageSchema = pageSchema(instructionRunSchema);
