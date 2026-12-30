import { z } from 'zod';
import { businessDateSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/** The terms of fixed and call deposits (platform #596, ADR 0068 N7). Money and rates are decimal
 * strings. */

export const TERM_STATUSES = ['RUNNING', 'MATURED', 'ROLLED', 'ENDED', 'ENDED_EARLY'] as const;
export type TermStatus = (typeof TERM_STATUSES)[number];
export const TERM_INSTRUCTIONS = ['ROLL_PRINCIPAL', 'ROLL_ALL', 'TRANSFER', 'PAY_OUT'] as const;
export type TermInstruction = (typeof TERM_INSTRUCTIONS)[number];

export const termSchema = z
  .object({
    id: uuidSchema,
    savings_account_id: uuidSchema,
    status: z.enum(TERM_STATUSES),
    principal: z.string(),
    currency_code: z.string(),
    rate_percent: z.string(),
    early_interest_percent: z.string(),
    term_months: z.number().int().nullable(),
    call_notice_days: z.number().int().nullable(),
    placed_on: businessDateSchema,
    matures_on: businessDateSchema.nullable(),
    called_on: businessDateSchema.nullable(),
    instruction: z.enum(TERM_INSTRUCTIONS).nullable(),
    transfer_to_savings_account_id: uuidSchema.nullable(),
    ended_on: businessDateSchema.nullable(),
    forfeited_interest: z.string().nullable(),
  })
  .transform((term) => ({
    id: term.id,
    status: term.status,
    principal: term.principal,
    currencyCode: term.currency_code,
    /** What it earns a year, all term long. */
    ratePercent: term.rate_percent,
    /** The part of its interest kept on ending early. */
    earlyInterestPercent: term.early_interest_percent,
    /** Of a fixed deposit. */
    months: term.term_months,
    /** Of a call deposit. */
    noticeDays: term.call_notice_days,
    placedOn: term.placed_on,
    /** Of a call deposit, once it is called. */
    endsOn: term.matures_on,
    calledOn: term.called_on,
    instruction: term.instruction,
    transferTo: term.transfer_to_savings_account_id,
    endedOn: term.ended_on,
    lostInterest: term.forfeited_interest,
  }));
export type DepositTerm = z.output<typeof termSchema>;
export const termPageSchema = pageSchema(termSchema);

/** What ending the running term today would come to. It promises nothing: the ending is worked out
 * again on the day it is approved. */
export const earlyEndingSchema = z
  .object({
    as_of: businessDateSchema,
    currency_code: z.string(),
    principal: z.string(),
    interest_amount: z.string(),
    forfeited_amount: z.string(),
    tax_percent: z.string().nullable(),
    withholding_tax_amount: z.string().nullable(),
    balance_after: z.string().nullable(),
    interest_behind: z.boolean(),
  })
  .transform((outlook) => ({
    asOf: outlook.as_of,
    currencyCode: outlook.currency_code,
    principal: outlook.principal,
    interest: outlook.interest_amount,
    lost: outlook.forfeited_amount,
    /** The three are `null` where the law set for the institution states no tax: it is refused then. */
    taxPercent: outlook.tax_percent,
    tax: outlook.withholding_tax_amount,
    staysInAccount: outlook.balance_after,
    /** The interest up to yesterday isn't worked out yet: it is refused until it is. */
    interestBehind: outlook.interest_behind,
  }));
export type EarlyEnding = z.output<typeof earlyEndingSchema>;
