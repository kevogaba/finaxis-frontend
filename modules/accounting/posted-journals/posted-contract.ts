import { z } from 'zod';
import { keysetPageSchema } from '@/lib/api/cursor-paging';
import { trimToMinorUnit, trimTrailingZeros } from '@/lib/accounting/money';
import { actorRefSchema, businessDateSchema, instantSchema, uuidSchema } from '@/lib/api/wire';

/**
 * Wire shapes for posted journals, the ledger's read side (contract E.3). Enum fields
 * (`entry_type`, `side`, `status`, `source_module`) are open strings: a value the backend adds parses
 * and displays as `Unknown (VALUE)` (see reference-data). Amounts, rates and functional amounts stay
 * decimal strings end to end (A.4). Dates are `dd-MM-yyyy` (A.3). The camelCase transform lives only
 * here.
 */

/** A decimal string, as the backend writes an amount, rate or functional amount. */
const decimalSchema = z.string().regex(/^-?\d+(\.\d+)?$/);

/** A journal's gapless entry number: a decimal string of digits, never a JavaScript number. */
const entryNumberSchema = z.string().regex(/^\d+$/);

/** `JournalLineResponse`: every field is present; the optional text fields are `null` when unset. */
const lineWireSchema = z.object({
  line_number: z.number().int(),
  account_id: uuidSchema,
  account_code: z.string(),
  account_name: z.string(),
  side: z.string(),
  amount: decimalSchema,
  currency_code: z.string(),
  functional_amount: decimalSchema,
  functional_currency_code: z.string(),
  functional_per_unit_rate: decimalSchema,
  narrative: z.string().nullable(),
  subledger_reference: z.string().nullable(),
  source_module: z.string(),
});

/** One posted line. The rate is kept as the backend sent it; the amounts lose only their zeros. */
export const postedJournalLineSchema = lineWireSchema.transform((line) => ({
  lineNumber: line.line_number,
  accountId: line.account_id,
  accountCode: line.account_code,
  accountName: line.account_name,
  side: line.side,
  amount: trimToMinorUnit(line.amount, line.currency_code),
  currencyCode: line.currency_code,
  functionalAmount: trimToMinorUnit(line.functional_amount, line.functional_currency_code),
  functionalCurrencyCode: line.functional_currency_code,
  functionalPerUnitRate: trimTrailingZeros(line.functional_per_unit_rate),
  narrative: line.narrative,
  subledgerReference: line.subledger_reference,
  sourceModule: line.source_module,
}));

export type PostedJournalLine = z.output<typeof postedJournalLineSchema>;

/** `JournalSummaryResponse`: one row of the search and the header of the full journal. */
const summaryWireSchema = z.object({
  id: uuidSchema,
  entry_number: entryNumberSchema,
  entry_type: z.string(),
  branch_id: uuidSchema.nullable(),
  fiscal_period_id: uuidSchema,
  posting_date: businessDateSchema,
  business_date: businessDateSchema,
  currency_code: z.string(),
  functional_currency_code: z.string(),
  total_functional_amount: decimalSchema,
  line_count: z.number().int(),
  narrative: z.string().nullable(),
  reverses_journal_entry_id: uuidSchema.nullable(),
  posted_at: instantSchema,
  posted_by: actorRefSchema,
  /** Who created and who submitted the manual journal behind it; `null` for any other journal. */
  prepared_by: actorRefSchema,
  submitted_by: actorRefSchema,
});

function summaryFrom(wire: z.output<typeof summaryWireSchema>) {
  return {
    id: wire.id,
    entryNumber: wire.entry_number,
    entryType: wire.entry_type,
    branchId: wire.branch_id,
    fiscalPeriodId: wire.fiscal_period_id,
    postingDate: wire.posting_date,
    businessDate: wire.business_date,
    currencyCode: wire.currency_code,
    functionalCurrencyCode: wire.functional_currency_code,
    // What the debit lines sum to, in the functional currency (E.3); the zeros past its minor unit are dropped.
    totalFunctionalAmount: trimToMinorUnit(
      wire.total_functional_amount,
      wire.functional_currency_code,
    ),
    lineCount: wire.line_count,
    narrative: wire.narrative,
    reversesJournalEntryId: wire.reverses_journal_entry_id,
    postedAt: wire.posted_at,
    postedBy: wire.posted_by,
    preparedBy: wire.prepared_by,
    submittedBy: wire.submitted_by,
  };
}

/** `PostedJournalResponse`: one of the journals a posting wrote, as the record that posted it names it. */
export const journalOfPostingSchema = z
  .object({
    journal_entry_id: uuidSchema,
    entry_number: z.string().regex(/^\d+$/),
    branch_id: uuidSchema.nullable(),
  })
  .transform((journal) => ({
    id: journal.journal_entry_id,
    entryNumber: journal.entry_number,
    branchId: journal.branch_id,
  }));

export type JournalOfPosting = z.output<typeof journalOfPostingSchema>;

export const postedJournalSummarySchema = summaryWireSchema.transform(summaryFrom);

export type PostedJournalSummary = z.output<typeof postedJournalSummarySchema>;

/** `JournalResponse`: the summary, the reversal that reversed it (if any) and its lines. */
export const postedJournalSchema = summaryWireSchema
  .extend({
    reversed_by_journal_entry_id: uuidSchema.nullable(),
    /** Every journal of its posting that the reader may see; `null` on the answer of a reversal. */
    posting_journals: z.array(journalOfPostingSchema).nullable(),
    /** The module that alone reverses it, with its own balance. */
    reversed_only_by: z.string().nullable(),
    lines: z.array(lineWireSchema),
  })
  .transform((wire) => ({
    ...summaryFrom(wire),
    reversedByJournalEntryId: wire.reversed_by_journal_entry_id,
    postingJournals: wire.posting_journals ?? [],
    reversedOnlyBy: wire.reversed_only_by,
    lines: wire.lines.map((line) => postedJournalLineSchema.parse(line)),
  }));

export type PostedJournal = z.output<typeof postedJournalSchema>;

/** A keyset page of summaries, newest first; `next_cursor` is set only when another row exists. */
export const postedJournalPageSchema = keysetPageSchema(postedJournalSummarySchema);

/**
 * `PostingRequestResponse`: the allow-listed request (the fingerprint and correlation ids are never
 * sent). `posted_at` is `null` while the request is `PENDING`.
 */
const postingRequestWireSchema = z.object({
  id: uuidSchema,
  source_module: z.string(),
  source_entity_type: z.string(),
  source_entity_id: uuidSchema,
  source_reference: z.string(),
  event_code: z.string(),
  status: z.string(),
  posting_rule_version_id: uuidSchema.nullable(),
  corrects_posting_request_id: uuidSchema.nullable(),
  posting_date: businessDateSchema,
  business_date: businessDateSchema,
  posted_at: instantSchema.nullable(),
});

export const postingRequestSchema = postingRequestWireSchema.transform((request) => ({
  id: request.id,
  sourceModule: request.source_module,
  sourceEntityType: request.source_entity_type,
  sourceEntityId: request.source_entity_id,
  sourceReference: request.source_reference,
  eventCode: request.event_code,
  status: request.status,
  postingRuleVersionId: request.posting_rule_version_id,
  correctsPostingRequestId: request.corrects_posting_request_id,
  postingDate: request.posting_date,
  businessDate: request.business_date,
  postedAt: request.posted_at,
}));

export type PostingRequest = z.output<typeof postingRequestSchema>;

/**
 * `JournalLineageResponse`: the posting request a journal came from, the journal itself (`null`
 * when the request has not posted yet), and the reversal and correction links.
 */
export const journalLineageSchema = z
  .object({
    posting_request: postingRequestSchema,
    journal: postedJournalSchema.nullable(),
    reversed_by_journal_entry_id: uuidSchema.nullable(),
    corrected_by_posting_request_id: uuidSchema.nullable(),
  })
  .transform((lineage) => ({
    postingRequest: lineage.posting_request,
    journal: lineage.journal,
    reversedByJournalEntryId: lineage.reversed_by_journal_entry_id,
    correctedByPostingRequestId: lineage.corrected_by_posting_request_id,
  }));

export type JournalLineage = z.output<typeof journalLineageSchema>;

/** `JournalReversalResponse`: the reversal, the journal it reversed, and whether it replayed. */
export const journalReversalSchema = z
  .object({
    reversal: postedJournalSchema,
    reversed_journal_entry_id: uuidSchema,
    replayed: z.boolean(),
  })
  .transform((result) => ({
    reversal: result.reversal,
    reversedJournalEntryId: result.reversed_journal_entry_id,
    replayed: result.replayed,
  }));

export type JournalReversal = z.output<typeof journalReversalSchema>;
