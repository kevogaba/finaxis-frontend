import { z } from 'zod';
import { keysetPageSchema } from '@/lib/api/cursor-paging';
import { trimToMinorUnit, trimTrailingZeros } from '@/lib/accounting/money';
import {
  actorRefSchema,
  businessDateSchema,
  instantSchema,
  pageSchema,
  uuidSchema,
} from '@/lib/api/wire';

/**
 * Wire shapes for manual journals (contract D.4). Enum fields (`status`, `side`) are open strings:
 * a value the backend adds parses and displays as `Unknown (VALUE)` (see reference-data). Amounts,
 * rates and functional amounts stay decimal strings end to end (A.4). The camelCase transform lives
 * only here.
 */

/** A decimal string, as the backend writes an amount, rate or functional amount. */
const decimalSchema = z.string().regex(/^-?\d+(\.\d+)?$/);

/** `ManualJournalLineResponse`. `functional_*` are `null` on a draft foreign line with no conversion. */
const lineWireSchema = z.object({
  line_number: z.number().int(),
  account_id: uuidSchema,
  account_code: z.string(),
  account_name: z.string(),
  side: z.string(),
  amount: decimalSchema,
  currency_code: z.string(),
  narrative: z.string().nullable(),
  functional_per_unit_rate: decimalSchema.nullable(),
  functional_amount: decimalSchema.nullable(),
  /** Required, never defaulted: an edit replaces every line, so a lost flag would be cleared. */
  settles_at_carrying: z.boolean(),
});

export const manualJournalLineSchema = lineWireSchema.transform((line) => ({
  lineNumber: line.line_number,
  accountId: line.account_id,
  accountCode: line.account_code,
  accountName: line.account_name,
  side: line.side,
  // The platform returns amounts at storage scale (`100.000000`); the zeros past the minor unit
  // carry no value, so every screen and the edit form see `100.00`.
  amount: trimToMinorUnit(line.amount, line.currency_code),
  currencyCode: line.currency_code,
  narrative: line.narrative,
  functionalPerUnitRate:
    line.functional_per_unit_rate === null
      ? null
      : trimTrailingZeros(line.functional_per_unit_rate),
  functionalAmount:
    line.functional_amount === null ? null : trimToMinorUnit(line.functional_amount, 'USD'),
  settlesAtCarrying: line.settles_at_carrying,
}));

export type ManualJournalLine = z.output<typeof manualJournalLineSchema>;

/** `ManualJournalSummaryResponse`: the list item and the header of the full journal. */
const summaryWireSchema = z.object({
  id: uuidSchema,
  status: z.string(),
  title: z.string(),
  narrative: z.string(),
  external_reference: z.string().nullable(),
  branch_id: uuidSchema.nullable(),
  transaction_date: businessDateSchema.nullable(),
  value_date: businessDateSchema.nullable(),
  posting_date: businessDateSchema.nullable(),
  status_reason: z.string().nullable(),
  journal_entry_id: uuidSchema.nullable(),
  row_version: z.number().int(),
  created_by: actorRefSchema,
  submitted_by: actorRefSchema,
  approved_by: actorRefSchema,
});

function summaryFrom(wire: z.output<typeof summaryWireSchema>) {
  return {
    id: wire.id,
    status: wire.status,
    title: wire.title,
    narrative: wire.narrative,
    externalReference: wire.external_reference,
    branchId: wire.branch_id,
    transactionDate: wire.transaction_date,
    valueDate: wire.value_date,
    postingDate: wire.posting_date,
    statusReason: wire.status_reason,
    journalEntryId: wire.journal_entry_id,
    rowVersion: wire.row_version,
    createdBy: wire.created_by,
    submittedBy: wire.submitted_by,
    approvedBy: wire.approved_by,
  };
}

export const manualJournalSummarySchema = summaryWireSchema.transform(summaryFrom);

export type ManualJournalSummary = z.output<typeof manualJournalSummarySchema>;

/** `ManualJournalResponse`: the summary plus its lines. */
export const manualJournalSchema = summaryWireSchema
  .extend({ functional_currency_code: z.string(), lines: z.array(lineWireSchema) })
  .transform((wire) => ({
    ...summaryFrom(wire),
    functionalCurrencyCode: wire.functional_currency_code,
    lines: wire.lines.map((line) => manualJournalLineSchema.parse(line)),
  }));

export type ManualJournal = z.output<typeof manualJournalSchema>;

/**
 * `ManualJournalPreviewResponse`: the lines as the journal would post them now, or as entered when
 * they can't be settled, and the code of everything that would refuse the posting.
 */
export const journalPreviewSchema = z
  .object({
    functional_currency_code: z.string(),
    lines: z.array(
      lineWireSchema.extend({
        market_functional_amount: decimalSchema.nullable(),
        added_on_posting: z.boolean(),
      }),
    ),
    problems: z.array(z.object({ code: z.string() })),
  })
  .transform((wire) => ({
    functionalCurrencyCode: wire.functional_currency_code,
    lines: wire.lines.map((line) => ({
      ...manualJournalLineSchema.parse(line),
      marketFunctionalAmount:
        line.market_functional_amount === null
          ? null
          : trimToMinorUnit(line.market_functional_amount, wire.functional_currency_code),
      addedOnPosting: line.added_on_posting,
    })),
    problems: wire.problems.map((problem) => problem.code),
  }));

export type JournalPreviewResult = z.output<typeof journalPreviewSchema>;

/** A keyset page of summaries, newest first; `next_cursor` is the last id returned on a full page. */
export const manualJournalPageSchema = keysetPageSchema(manualJournalSummarySchema);

/** `ManualJournalRevisionResponse`: one amendment, with the header and lines it replaced them with. */
const revisionWireSchema = z.object({
  revision_number: z.number().int(),
  replaced_row_version: z.number().int(),
  title: z.string(),
  narrative: z.string(),
  external_reference: z.string().nullable(),
  branch_id: uuidSchema.nullable(),
  transaction_date: businessDateSchema.nullable(),
  value_date: businessDateSchema.nullable(),
  posting_date: businessDateSchema.nullable(),
  lines: z.array(lineWireSchema),
  amended_by: uuidSchema,
  amended_at: instantSchema,
});

export const manualJournalRevisionSchema = revisionWireSchema.transform((revision) => ({
  revisionNumber: revision.revision_number,
  replacedRowVersion: revision.replaced_row_version,
  title: revision.title,
  narrative: revision.narrative,
  externalReference: revision.external_reference,
  branchId: revision.branch_id,
  transactionDate: revision.transaction_date,
  valueDate: revision.value_date,
  postingDate: revision.posting_date,
  lines: revision.lines.map((line) => manualJournalLineSchema.parse(line)),
  amendedBy: revision.amended_by,
  amendedAt: revision.amended_at,
}));

export type ManualJournalRevision = z.output<typeof manualJournalRevisionSchema>;

/** An offset page of revisions, oldest first. */
export const manualJournalRevisionPageSchema = pageSchema(manualJournalRevisionSchema);

/** `ManualJournalApprovalResponse`: the posted journal, its entry id and gapless entry number. */
export const manualJournalApprovalSchema = z
  .object({
    manual_journal: manualJournalSchema,
    journal_entry_id: uuidSchema,
    entry_number: decimalSchema,
    business_date: businessDateSchema,
    line_count: z.number().int(),
  })
  .transform((approval) => ({
    manualJournal: approval.manual_journal,
    journalEntryId: approval.journal_entry_id,
    entryNumber: approval.entry_number,
    businessDate: approval.business_date,
    lineCount: approval.line_count,
  }));

export type ManualJournalApproval = z.output<typeof manualJournalApprovalSchema>;
