import { randomUUID } from 'node:crypto';
import { actorRef } from './access.mts';
import type { AccessContext } from './access.mts';
import { fiscalPeriodCovering } from './routes/fiscal-calendar.mts';
import { glAccountIdForCode, lineAccountWire } from './routes/gl-accounts.mts';
import { ACCOUNTING_SCENARIO_IDS, IDS } from './scenarios.mts';
import type {
  FakeJournalEntry,
  FakeJournalLine,
  FakeManualJournal,
  FakeManualJournalLine,
  FakePostingRequest,
  RunState,
} from './state.mts';

/**
 * The run's posted ledger (`JournalController`, contract E). One store, written by a manual approval
 * (`recordManualPosting`, routes/manual-journals.mts) and by a reversal (routes/journals.mts), and
 * read by the journal routes through the wire shapes below. Entry numbers are gapless per run: the
 * manual approvals and the reversals share `state.journalEntrySequence`.
 *
 * Seed (per run, with the manual journals; `seedLedgerIfAbsent`). 45 entries, all `KES` functional,
 * ids `journalEntrySeedId(n)`, requests `postingRequestSeedId(n)`:
 * - 1-30 `MANUAL` from the posted manual journals 1-30, numbers `1001`-`1030`, branch, dates and lines
 *   from the manual journal at storage scale; posted by `SEED_POSTER` except 30, posted by the
 *   approver; prepared by the accountant. Request `MANUAL_JOURNAL` (Assumption 4).
 * - 31-38 `STANDARD` savings deposits (numbers `986`-`993`), branches alternating Head Office (odd n)
 *   and Westlands (even n), posting dates `2026-08-03` onward.
 * - 39 `STANDARD` USD deposit (Head Office, rate `129.5000000000`); 40 `STANDARD` branchless, two
 *   lines of `98765432109876543.21`; 41 "Duplicate deposit" (Westlands); 42 `REVERSAL` of 41 (Westlands,
 *   "Posted twice by the teller"); 43 "Corrected deposit" (Westlands) whose request corrects 41's;
 *   44 `REVALUATION` (branchless, `FX_REVALUATION`); 45 "Loan disbursement" (Head Office, `loans`).
 *   Numbers `986` to `1000`, below the manual approvals' `1031` onward.
 * Branch counts: Head Office 16, Westlands 17, branchless 12.
 *
 * The fake-only field `requestedPostingDate` is never on the wire. Amounts
 * are decimal strings at storage scale (`NUMERIC(23,6)`), so a sum is exact (BigInt, never a float).
 */

const pad12 = (n: number): string => String(n).padStart(12, '0');

/** The id of the posted journal (entry) `n` (1 to 45). */
export const journalEntrySeedId = (n: number): string => `e9000000-0000-4000-8000-${pad12(n)}`;

/** The id of the posting request of entry `n` (1 to 45). */
export const postingRequestSeedId = (n: number): string => `ea000000-0000-4000-8000-${pad12(n)}`;

/** The former approver who posted the seeded entries 1-29 (no member of the run). */
export const SEED_POSTER = 'd1000000-0000-4000-8000-000000000099';

/** The functional currency of the Greenfield tenant (the only tenant the accounting scenarios use). */
export const GREENFIELD_FUNCTIONAL_CURRENCY = 'KES';

/** The posting rule version the savings deposits were posted under. */
const SAVINGS_RULE_VERSION = 'ec000000-0000-4000-8000-000000000001';

/** The fake's deposit ids (`DEPOSIT` source entities), one per seeded deposit. */
const depositId = (n: number): string => `e4000000-0000-4000-8000-${pad12(n)}`;

const SEEDED_NUMBER_BASE = 955;
const MANUAL_NUMBER_BASE = 1000;
const POSTED_AT_TIME = 'T15:00:00Z';
const TEN6 = BigInt(1000000);

// --- Decimals and dates -----------------------------------------------------------------------

/** An amount as the platform stores and returns it: at scale 6 (contract A.4). */
export const atStorageScale = (value: string): string => {
  const [whole = '', fraction = ''] = value.split('.');
  return fraction.length >= 6 ? value : `${whole}.${fraction.padEnd(6, '0')}`;
};

/** A non-negative storage-scale decimal string as units of 10^-6. */
const unitsOf = (value: string): bigint => {
  const [whole = '', fraction = ''] = value.split('.');
  return BigInt(`${whole}${fraction.padEnd(6, '0')}`);
};

/** The exact sum of storage-scale decimal strings, at scale 6. */
export function sumAtStorageScale(values: readonly string[]): string {
  const total = values.reduce((sum, value) => sum + unitsOf(value), BigInt(0));
  return `${String(total / TEN6)}.${String(total % TEN6).padStart(6, '0')}`;
}

/** A wire date (`dd-MM-yyyy`) as ISO, or null when it is not a date that exists. */
export function isoOfWire(wire: string): string | null {
  if (!/^\d{2}-\d{2}-\d{4}$/.test(wire)) return null;
  const iso = `${wire.slice(6, 10)}-${wire.slice(3, 5)}-${wire.slice(0, 2)}`;
  const ms = Date.parse(`${iso}T00:00:00Z`);
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== iso) return null;
  return iso;
}

/** An ISO date as the wire's `dd-MM-yyyy`. */
export const wireOfIso = (iso: string): string =>
  `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;

/** `iso` moved by `days` calendar days (ISO). */
const addDays = (iso: string, days: number): string =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

/** The organisation's business date as ISO, or null when it is not set. */
export function businessDateIsoOf(state: RunState, organisationId: string): string | null {
  const row = state.businessDates.find((candidate) => candidate.organisationId === organisationId);
  return row === undefined ? null : isoOfWire(row.date);
}

/** The fiscal period id covering an ISO date; throws when none does (a fake seed error). */
export function periodIdOf(state: RunState, isoDate: string): string {
  const period = fiscalPeriodCovering(state, isoDate);
  if (period === undefined) throw new Error(`no fiscal period covers ${isoDate}`);
  return period.id;
}

// --- The store --------------------------------------------------------------------------------

/** The run's entries; empty until `seedLedgerIfAbsent` ran (the manual-journal seed does it). */
export function entriesOf(state: RunState): FakeJournalEntry[] {
  return state.journalEntries ?? [];
}

/** The next entry number of the run (gapless, shared by approvals and reversals). */
export function nextEntryNumber(state: RunState): string {
  const next = (state.journalEntrySequence ?? MANUAL_NUMBER_BASE + 30) + 1;
  state.journalEntrySequence = next;
  return String(next);
}

const lineOfSeed = (
  code: string,
  side: string,
  amount: string,
  sourceModule: string,
  subledgerReference: string | null = null,
): FakeJournalLine => ({
  accountId: glAccountIdForCode(code),
  side,
  amount: atStorageScale(amount),
  currencyCode: 'KES',
  functionalAmount: atStorageScale(amount),
  functionalPerUnitRate: '1.0000000000',
  narrative: null,
  subledgerReference,
  sourceModule,
});

/** A manual journal's posted line, as the ledger holds it (the rate and functional amount are set). */
function postedLineOf(line: FakeManualJournalLine): FakeJournalLine {
  if (line.functionalAmount === null || line.functionalPerUnitRate === null) {
    throw new Error('a posted manual line needs its functional amount and rate');
  }
  return {
    accountId: line.accountId,
    side: line.side,
    amount: atStorageScale(line.amount),
    currencyCode: line.currencyCode,
    functionalAmount: atStorageScale(line.functionalAmount),
    functionalPerUnitRate: line.functionalPerUnitRate,
    narrative: line.narrative,
    subledgerReference: null,
    sourceModule: 'accounting',
  };
}

/** Seeds the run's ledger once: the posted manual journals (`manualJournals`, those already POSTED)
 * and entries 31-45. Called by the manual-journal seed, which holds the manual journals. */
export function seedLedgerIfAbsent(
  state: RunState,
  manualJournals: readonly FakeManualJournal[],
): void {
  if (state.journalEntries !== undefined) return;
  const entries: FakeJournalEntry[] = [];

  for (const journal of manualJournals) {
    if (journal.status !== 'POSTED' || journal.journalEntryId === null) continue;
    const n = Number(journal.entryNumber) - MANUAL_NUMBER_BASE;
    const postingDate = journal.postingDate ?? '';
    entries.push({
      id: journal.journalEntryId,
      entryNumber: journal.entryNumber ?? '',
      entryType: 'MANUAL',
      branchId: journal.branchId,
      fiscalPeriodId: periodIdOf(state, postingDate),
      postingDate,
      businessDate: postingDate,
      currencyCode: 'KES',
      functionalCurrencyCode: GREENFIELD_FUNCTIONAL_CURRENCY,
      narrative: journal.narrative,
      reversesJournalEntryId: null,
      postedAt: `${postingDate}${POSTED_AT_TIME}`,
      postedBy: n === 30 ? ACCOUNTING_SCENARIO_IDS.members.approver.user : SEED_POSTER,
      preparedBy: journal.createdBy,
      lines: journal.lines.map(postedLineOf),
      request: {
        id: postingRequestSeedId(n),
        sourceModule: 'accounting',
        sourceEntityType: 'MANUAL_JOURNAL',
        sourceEntityId: journal.id,
        sourceReference: `manual-journal:${journal.id}`,
        eventCode: 'MANUAL_JOURNAL',
        postingRuleVersionId: null,
        correctsPostingRequestId: null,
        requestedPostingDate: null,
      },
    });
  }

  // Entries 31-45: the non-manual seeds, numbered 986 to 1000.
  const savingsRequest = (n: number, reference: string, correctsPostingRequestId: string | null) =>
    ({
      id: postingRequestSeedId(n),
      sourceModule: 'savings',
      sourceEntityType: 'DEPOSIT',
      sourceEntityId: depositId(n),
      sourceReference: reference,
      eventCode: 'SAVINGS_DEPOSIT',
      postingRuleVersionId: SAVINGS_RULE_VERSION,
      correctsPostingRequestId,
      requestedPostingDate: null,
    }) satisfies FakePostingRequest;
  const seeded = (
    n: number,
    fields: Pick<FakeJournalEntry, 'entryType' | 'branchId' | 'narrative' | 'lines'> &
      Partial<Pick<FakeJournalEntry, 'reversesJournalEntryId' | 'currencyCode'>> & {
        postingDate: string;
        request: FakePostingRequest;
        postedBy?: string;
      },
  ): FakeJournalEntry => ({
    id: journalEntrySeedId(n),
    entryNumber: String(SEEDED_NUMBER_BASE + n),
    currencyCode: 'KES',
    functionalCurrencyCode: GREENFIELD_FUNCTIONAL_CURRENCY,
    reversesJournalEntryId: null,
    fiscalPeriodId: periodIdOf(state, fields.postingDate),
    businessDate: fields.postingDate,
    postedAt: `${fields.postingDate}${POSTED_AT_TIME}`,
    postedBy: fields.postedBy ?? SEED_POSTER,
    preparedBy: null,
    ...fields,
    postingDate: fields.postingDate,
  });

  for (let n = 31; n <= 38; n += 1) {
    const amount = `${String(n)}000.00`;
    entries.push(
      seeded(n, {
        entryType: 'STANDARD',
        branchId: n % 2 === 1 ? IDS.headOffice : IDS.westlands,
        narrative: 'Savings deposit',
        postingDate: addDays('2026-08-03', n - 31),
        lines: [
          lineOfSeed('1000-1.2', 'DEBIT', amount, 'savings'),
          lineOfSeed('2000-3.1', 'CREDIT', amount, 'savings', `MEMBER-${String(n)}`),
        ],
        request: savingsRequest(n, `DEP-2026-0${String(n)}`, null),
      }),
    );
  }

  entries.push(
    seeded(39, {
      entryType: 'STANDARD',
      branchId: IDS.headOffice,
      narrative: null,
      currencyCode: 'USD',
      postingDate: '2026-08-10',
      lines: [
        {
          accountId: glAccountIdForCode('1000-3.2'),
          side: 'DEBIT',
          amount: atStorageScale('1000.00'),
          currencyCode: 'USD',
          functionalAmount: atStorageScale('129500.00'),
          functionalPerUnitRate: '129.5000000000',
          narrative: null,
          subledgerReference: null,
          sourceModule: 'savings',
        },
        lineOfSeed('4000-1.2', 'CREDIT', '129500.00', 'savings'),
      ],
      request: savingsRequest(39, 'DEP-2026-039', null),
    }),
    seeded(40, {
      entryType: 'STANDARD',
      branchId: null,
      narrative: null,
      postingDate: '2026-08-12',
      lines: [
        lineOfSeed('1000-1.2', 'DEBIT', '98765432109876543.21', 'savings'),
        lineOfSeed('2000-3.1', 'CREDIT', '98765432109876543.21', 'savings'),
      ],
      request: savingsRequest(40, 'DEP-2026-040', null),
    }),
  );

  const duplicate = seeded(41, {
    entryType: 'STANDARD',
    branchId: IDS.westlands,
    narrative: 'Duplicate deposit',
    postingDate: '2026-08-20',
    lines: [
      lineOfSeed('1000-1.2', 'DEBIT', '41000.00', 'savings'),
      lineOfSeed('2000-3.1', 'CREDIT', '41000.00', 'savings'),
    ],
    request: savingsRequest(41, 'DEP-2026-041', null),
  });
  entries.push(duplicate);

  const reversalRequest: FakePostingRequest = {
    id: postingRequestSeedId(42),
    sourceModule: 'accounting',
    sourceEntityType: 'JOURNAL_REVERSAL',
    sourceEntityId: duplicate.id,
    sourceReference: `reversal:${duplicate.id}`,
    eventCode: 'JOURNAL_REVERSAL',
    postingRuleVersionId: null,
    correctsPostingRequestId: null,
    requestedPostingDate: null,
  };
  entries.push(
    seeded(42, {
      entryType: 'REVERSAL',
      branchId: IDS.westlands,
      narrative: 'Posted twice by the teller',
      postingDate: '2026-08-21',
      reversesJournalEntryId: duplicate.id,
      lines: duplicate.lines.map((line) => ({
        ...line,
        side: line.side === 'DEBIT' ? 'CREDIT' : 'DEBIT',
        sourceModule: 'accounting',
      })),
      request: reversalRequest,
    }),
    seeded(43, {
      entryType: 'STANDARD',
      branchId: IDS.westlands,
      narrative: 'Corrected deposit',
      postingDate: '2026-08-21',
      lines: [
        lineOfSeed('1000-1.2', 'DEBIT', '42500.00', 'savings'),
        lineOfSeed('2000-3.1', 'CREDIT', '42500.00', 'savings'),
      ],
      request: savingsRequest(43, 'DEP-2026-043', postingRequestSeedId(41)),
    }),
    seeded(44, {
      entryType: 'REVALUATION',
      branchId: null,
      narrative: 'FX revaluation, August',
      postingDate: '2026-08-31',
      lines: [
        lineOfSeed('1000-1.2', 'DEBIT', '1250.00', 'accounting'),
        lineOfSeed('4000-1.2', 'CREDIT', '1250.00', 'accounting'),
      ],
      request: {
        id: postingRequestSeedId(44),
        sourceModule: 'accounting',
        sourceEntityType: 'FX_REVALUATION',
        sourceEntityId: depositId(44),
        sourceReference: 'fx-revaluation:2026-08',
        eventCode: 'FX_REVALUATION',
        postingRuleVersionId: null,
        correctsPostingRequestId: null,
        requestedPostingDate: null,
      },
    }),
    seeded(45, {
      entryType: 'STANDARD',
      branchId: IDS.headOffice,
      narrative: 'Loan disbursement',
      postingDate: '2026-09-07',
      lines: [
        lineOfSeed('1000-1.2', 'DEBIT', '50000.00', 'loans'),
        lineOfSeed('2000-3.1', 'CREDIT', '50000.00', 'loans'),
      ],
      request: {
        id: postingRequestSeedId(45),
        sourceModule: 'loans',
        sourceEntityType: 'LOAN',
        sourceEntityId: depositId(45),
        sourceReference: 'LN-2026-045',
        eventCode: 'LOAN_DISBURSEMENT',
        postingRuleVersionId: null,
        correctsPostingRequestId: null,
        requestedPostingDate: null,
      },
    }),
  );

  state.journalEntries = entries;
}

/**
 * Records a manual approval's posting (the entry and its request, Assumption 4). The approval has set
 * the journal's posting date and checked its period; `businessDateIso` is the run's business date.
 * Takes the next entry number from the shared sequence.
 */
export function recordManualPosting(
  state: RunState,
  journal: FakeManualJournal,
  actorId: string,
  businessDateIso: string,
): { id: string; entryNumber: string } {
  const id = randomUUID();
  const entryNumber = nextEntryNumber(state);
  const postingDate = journal.postingDate ?? businessDateIso;
  const settlement = journal.lines.find((line) => line.side === 'DEBIT')?.currencyCode ?? 'KES';
  entriesOf(state).push({
    id,
    entryNumber,
    entryType: 'MANUAL',
    branchId: journal.branchId,
    fiscalPeriodId: periodIdOf(state, postingDate),
    postingDate,
    businessDate: businessDateIso,
    currencyCode: settlement,
    functionalCurrencyCode: GREENFIELD_FUNCTIONAL_CURRENCY,
    narrative: journal.narrative,
    reversesJournalEntryId: null,
    postedAt: new Date().toISOString(),
    postedBy: actorId,
    preparedBy: journal.createdBy,
    lines: journal.lines.map(postedLineOf),
    request: {
      id: randomUUID(),
      sourceModule: 'accounting',
      sourceEntityType: 'MANUAL_JOURNAL',
      sourceEntityId: journal.id,
      sourceReference: `manual-journal:${journal.id}`,
      eventCode: 'MANUAL_JOURNAL',
      postingRuleVersionId: null,
      correctsPostingRequestId: null,
      requestedPostingDate: null,
    },
  });
  return { id, entryNumber };
}

// --- Wire shapes ------------------------------------------------------------------------------

/** The entry whose reversal this is, if any (`reversed_by_journal_entry_id`, derived). */
const reversedByOf = (state: RunState, entry: FakeJournalEntry): string | null =>
  entriesOf(state).find((candidate) => candidate.reversesJournalEntryId === entry.id)?.id ?? null;

/** The manual journal a posting came from; any other posting has none. */
const manualJournalOf = (state: RunState, { request }: FakeJournalEntry) =>
  request.sourceEntityType === 'MANUAL_JOURNAL'
    ? state.manualJournals?.find(({ id }) => id === request.sourceEntityId)
    : undefined;

/** `JournalSummaryResponse`: a list item, with no lines. */
export const summaryWire = (access: AccessContext, entry: FakeJournalEntry) => ({
  id: entry.id,
  entry_number: entry.entryNumber,
  entry_type: entry.entryType,
  branch_id: entry.branchId,
  fiscal_period_id: entry.fiscalPeriodId,
  posting_date: wireOfIso(entry.postingDate),
  business_date: wireOfIso(entry.businessDate),
  currency_code: entry.currencyCode,
  functional_currency_code: entry.functionalCurrencyCode,
  total_functional_amount: sumAtStorageScale(
    entry.lines.filter((line) => line.side === 'DEBIT').map((line) => line.functionalAmount),
  ),
  line_count: entry.lines.length,
  narrative: entry.narrative,
  reverses_journal_entry_id: entry.reversesJournalEntryId,
  posted_at: entry.postedAt,
  posted_by: actorRef(access, access.organisation.id, entry.postedBy),
  prepared_by: actorRef(
    access,
    access.organisation.id,
    manualJournalOf(access.state, entry)?.createdBy,
  ),
  submitted_by: actorRef(
    access,
    access.organisation.id,
    manualJournalOf(access.state, entry)?.submittedBy,
  ),
});

/** `JournalLineResponse`. */
const lineWire = (
  state: RunState,
  entry: FakeJournalEntry,
  line: FakeJournalLine,
  index: number,
) => ({
  line_number: index + 1,
  account_id: line.accountId,
  ...lineAccountWire(state, line.accountId),
  side: line.side,
  amount: line.amount,
  currency_code: line.currencyCode,
  functional_amount: line.functionalAmount,
  functional_currency_code: entry.functionalCurrencyCode,
  functional_per_unit_rate: line.functionalPerUnitRate,
  narrative: line.narrative,
  subledger_reference: line.subledgerReference,
  source_module: line.sourceModule,
});

/** `JournalResponse`: the summary with its lines and `reversed_by_journal_entry_id`. */
/** `PostedJournalResponse`: a journal as the record that posted it names it. */
export const journalRef = (entry: FakeJournalEntry) => ({
  journal_entry_id: entry.id,
  entry_number: entry.entryNumber,
  branch_id: entry.branchId,
});

/** Every journal one posting request wrote, in number order. */
export const journalsOfRequest = (state: RunState, requestId: string | null) =>
  requestId === null
    ? []
    : entriesOf(state)
        .filter((entry) => entry.request.id === requestId)
        .sort((a, b) => Number(a.entryNumber) - Number(b.entryNumber));

export function entryWire(access: AccessContext, entry: FakeJournalEntry) {
  const { state } = access;
  return {
    ...summaryWire(access, entry),
    reversed_by_journal_entry_id: reversedByOf(state, entry),
    posting_journals: journalsOfRequest(state, entry.request.id).map(journalRef),
    // Its module keeps a balance that moves with the journal, so it alone reverses it.
    reversed_only_by: entry.request.sourceModule === 'shares' ? 'shares' : null,
    lines: entry.lines.map((line, index) => lineWire(state, entry, line, index)),
  };
}

/** `JournalLineageResponse`: the request, the journal, and the derived reversal and correction. */
export function lineageWire(access: AccessContext, entry: FakeJournalEntry) {
  const { state } = access;
  const request = entry.request;
  const correction = entriesOf(state).find(
    (candidate) => candidate.request.correctsPostingRequestId === request.id,
  );
  return {
    posting_request: {
      id: request.id,
      source_module: request.sourceModule,
      source_entity_type: request.sourceEntityType,
      source_entity_id: request.sourceEntityId,
      source_reference: request.sourceReference,
      event_code: request.eventCode,
      status: 'POSTED',
      posting_rule_version_id: request.postingRuleVersionId,
      corrects_posting_request_id: request.correctsPostingRequestId,
      posting_date: wireOfIso(entry.postingDate),
      business_date: wireOfIso(entry.businessDate),
      posted_at: entry.postedAt,
    },
    journal: entryWire(access, entry),
    reversed_by_journal_entry_id: reversedByOf(state, entry),
    corrected_by_posting_request_id: correction?.request.id ?? null,
  };
}
