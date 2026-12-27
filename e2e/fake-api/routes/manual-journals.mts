import {
  actorRef,
  requireAuthority,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import {
  objectBody,
  problem,
  ProblemError,
  readBody,
  sendJson,
  stringField,
  UUID,
} from '../http.mts';
import type { Violation } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { sendNamed } from '../named.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import { ACCOUNTING_SCENARIO_IDS, IDS } from '../scenarios.mts';
import { journalEntrySeedId, recordManualPosting, seedLedgerIfAbsent } from '../ledger.mts';
import type {
  FakeGlAccount,
  FakeManualJournal,
  FakeManualJournalLine,
  FakeManualJournalRevision,
  RunState,
} from '../state.mts';
import { fiscalPeriodCovering } from './fiscal-calendar.mts';
import { functionalDebitTotal, requireWithinLimit } from './authority-limits.mts';
import { chartOf, glAccountIdForCode, lineAccountWire } from './gl-accounts.mts';
import { requireRatesWithinTolerance } from './exchange-rate-tolerances.mts';

/**
 * Manual journals (`ManualJournalController`, `/api/v1/accounting/manual-journals`, contract D). The
 * list is keyset by journal id, newest first: `cursor` is the last id of the previous page, the page
 * resumes strictly before it, and a full page always returns one (§A.2), so the page after a full
 * last page is empty with a null cursor. The revisions are an offset page (`ApiPage`), oldest first.
 *
 * Seed (per run, on the first manual-journal call; ids from the exported helpers). 45 journals, all
 * listed, newest first by id; makers are the accountant unless stated; accounts by code through
 * `glAccountIdForCode`; functional currency `KES`:
 * - 1-30 `POSTED` ("Posted journal NN"), posting dates over January to July 2026, branch cycling Head
 *   Office, Westlands and null, `journal_entry_id` `journalEntrySeedId(n)`, entry numbers `1001`…`1030`.
 * - 31-32 `CANCELLED` by the maker; 33-34 `CANCELLED` stranded (`status_reason` "Maker left the
 *   organisation").
 * - 35 `DRAFT` "Accrue August rent" (posting 31-08-2026, row version 3) with two revisions: the first
 *   replaced the title "Accrue rent", the second replaced two `140000.00` lines.
 * - 36 `DRAFT` "USD deposit received" (a USD debit at rate `129.5000000000`, functional `129500.00`).
 * - 37 `DRAFT` "USD fee awaiting rate" (the USD line has no rate). 38 `DRAFT` "Undated reclassification".
 * - 39 `DRAFT` "Year-end reclassification" (two lines of `98765432109876543.21`).
 * - 40 `DRAFT` "All roles draft", made by the all-roles member.
 * - 41 `PENDING_APPROVAL` "Office supplies" (one revision); 42 "Head Office petty cash" (Head Office);
 *   43 "Westlands USD transfer" (Westlands, a converted USD line); 44 "August accrual correction"
 *   (posted 15-08-2026, so backdated); 45 "All roles submission" (undated, made and submitted by the
 *   all-roles member).
 * Every journal carries a fake-only `createdBy`; a submitted one also `submittedBy`, never on the wire.
 *
 * A run whose tolerances hold an approved default checks each foreign line's rate on submit and
 * approve (`requireRatesWithinTolerance`); no ordinary accounting scenario has one.
 *
 * Not modelled (the fake's limits): the FX rounding line, control-account references, a settlement's
 * restatement at its carried value on approval (the preview shows one, every balance being carried at
 * `CARRYING_RATE`), and the close-readiness link to pending journals (slice 3's fake close stays as
 * it is).
 */

const STATUSES: readonly string[] = ['DRAFT', 'PENDING_APPROVAL', 'POSTED', 'CANCELLED'];
const SIDES: readonly string[] = ['DEBIT', 'CREDIT'];
const WIRE_DATE = /^\d{2}-\d{2}-\d{4}$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;
const AMOUNT_PATTERN = /^-?\d{1,17}(\.\d{1,6})?$/;
const RATE_PATTERN = /^(?=.*[1-9])0*\d{1,10}(\.\d{1,10}0*)?$/;
const FUNCTIONAL_PATTERN = /^(?=.*[1-9])\d{1,17}(\.\d{1,6})?$/;
/** Minor units of the currencies a line may carry (the rest of the fake's currencies take 2). */
const MINOR_UNITS: Readonly<Record<string, number>> = { KES: 2, USD: 2, UGX: 0 };
const TITLE_MAX = 200;
const NARRATIVE_MAX = 500;
const EXTERNAL_REFERENCE_MAX = 100;
const REASON_MAX = 500;
const MIN_LINES = 2;
const MAX_LINES = 200;
const DEFAULT_PAGE_SIZE = 25;
const DEFAULT_REVISION_PAGE_SIZE = 25;
/** The seeded entries are 1001 to 1030, so the next approval issues 1031. */
const SEEDED_ENTRIES = 30;

const CREATE_KEYS: readonly string[] = [
  'title',
  'narrative',
  'external_reference',
  'branch_id',
  'transaction_date',
  'value_date',
  'posting_date',
  'lines',
];
const AMEND_KEYS: readonly string[] = ['row_version', ...CREATE_KEYS];
const LINE_KEYS: readonly string[] = [
  'side',
  'account_id',
  'amount',
  'currency_code',
  'narrative',
  'functional_per_unit_rate',
  'functional_amount',
  'settles_at_carrying',
];

const SEED_TIME = '2026-12-01T08:00:00Z';
const SEED_ACCOUNTANT = ACCOUNTING_SCENARIO_IDS.members.accountant.user;
const SEED_ALL_ROLES = ACCOUNTING_SCENARIO_IDS.members.allRoles.user;

const pad2 = (n: number): string => String(n).padStart(2, '0');
const pad12 = (n: number): string => String(n).padStart(12, '0');

/** The id of the seeded manual journal `n` (1 to 45). */
export const manualJournalSeedId = (n: number): string => `e8000000-0000-4000-8000-${pad12(n)}`;

/** The id of the posted journal's entry, for seeded journal `n` (1 to 30); see ledger.mts. */
export { journalEntrySeedId } from '../ledger.mts';

// --- Decimals and dates (BigInt, never a float) -----------------------------------------------

const ZERO = BigInt(0);
const TEN = BigInt(10);
const TWO = BigInt(2);

/** An amount as the platform stores and returns it: at scale 6 (`NUMERIC(23,6)`, contract A.4). */
const atStorageScale = (value: string): string => {
  const [whole = '', fraction = ''] = value.split('.');
  return fraction.length >= 6 ? value : `${whole}.${fraction.padEnd(6, '0')}`;
};

/** The scale of an amount once trailing zeros are stripped (`MoneyPolicy` uses `stripTrailingZeros`). */
export const strippedScale = (value: string): number =>
  (value.split('.')[1] ?? '').replace(/0+$/, '').length;

/** A decimal string as units of 10^-scale. */
export interface Dec {
  units: bigint;
  scale: number;
}

export function decOf(text: string): Dec {
  const negative = text.startsWith('-');
  const digits = negative ? text.slice(1) : text;
  const [whole = '', fraction = ''] = digits.split('.');
  const units = BigInt(`${whole}${fraction}`);
  return { units: negative ? -units : units, scale: fraction.length };
}

const ONE: Dec = { units: BigInt(1), scale: 0 };

/** The units of `d` at a scale no smaller than its own. */
const unitsAt = (d: Dec, scale: number): bigint => d.units * TEN ** BigInt(scale - d.scale);

export function compareDec(a: Dec, b: Dec): number {
  const scale = Math.max(a.scale, b.scale);
  const x = unitsAt(a, scale);
  const y = unitsAt(b, scale);
  return x < y ? -1 : x > y ? 1 : 0;
}

function addDec(a: Dec, b: Dec): Dec {
  const scale = Math.max(a.scale, b.scale);
  return { units: unitsAt(a, scale) + unitsAt(b, scale), scale };
}

export const sumOf = (values: readonly Dec[]): Dec =>
  values.reduce(addDec, { units: ZERO, scale: 0 });

export const multiplyDec = (a: Dec, b: Dec): Dec => ({
  units: a.units * b.units,
  scale: a.scale + b.scale,
});

/** A non-negative decimal rounded to `minor` places, halves to even (`MoneyPolicy.roundToMinorUnit`). */
export function roundHalfEven(d: Dec, minor: number): Dec {
  if (d.scale <= minor) return { units: unitsAt(d, minor), scale: minor };
  const divisor = TEN ** BigInt(d.scale - minor);
  let quotient = d.units / divisor;
  const twiceRemainder = TWO * (d.units % divisor);
  if (twiceRemainder > divisor || (twiceRemainder === divisor && quotient % TWO === BigInt(1))) {
    quotient += BigInt(1);
  }
  return { units: quotient, scale: minor };
}

export const minorOf = (currencyCode: string): number => MINOR_UNITS[currencyCode] ?? 2;

/** A wire date (`dd-MM-yyyy`) as ISO, or null when it is not a date that exists. */
function isoOfWire(wire: string): string | null {
  if (!WIRE_DATE.test(wire)) return null;
  const iso = `${wire.slice(6, 10)}-${wire.slice(3, 5)}-${wire.slice(0, 2)}`;
  const ms = Date.parse(`${iso}T00:00:00Z`);
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== iso) return null;
  return iso;
}

const wireOfIso = (iso: string): string =>
  `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;

// --- The run's ledger -------------------------------------------------------------------------

function seedLedger(): { journals: FakeManualJournal[]; revisions: FakeManualJournalRevision[] } {
  const journals: FakeManualJournal[] = [];
  const revisions: FakeManualJournalRevision[] = [];
  const branches: readonly (string | null)[] = [IDS.headOffice, IDS.westlands, null];

  const kes = (side: string, code: string, amount: string): FakeManualJournalLine => ({
    accountId: glAccountIdForCode(code),
    side,
    amount: atStorageScale(amount),
    currencyCode: 'KES',
    narrative: null,
    functionalPerUnitRate: '1.0000000000',
    functionalAmount: atStorageScale(amount),
  });
  const usd = (
    side: string,
    code: string,
    amount: string,
    rate: string | null = null,
    functional: string | null = null,
  ): FakeManualJournalLine => ({
    accountId: glAccountIdForCode(code),
    side,
    amount: atStorageScale(amount),
    currencyCode: 'USD',
    narrative: null,
    functionalPerUnitRate: rate,
    functionalAmount: functional === null ? null : atStorageScale(functional),
  });
  const journalOf = (n: number, fields: Partial<FakeManualJournal>): FakeManualJournal => ({
    id: manualJournalSeedId(n),
    status: 'DRAFT',
    title: `Seeded journal ${pad2(n)}`,
    narrative: 'Seeded journal',
    externalReference: null,
    branchId: null,
    transactionDate: null,
    valueDate: null,
    postingDate: null,
    statusReason: null,
    journalEntryId: null,
    rowVersion: 1,
    lines: [],
    createdBy: SEED_ACCOUNTANT,
    createdAt: SEED_TIME,
    updatedAt: SEED_TIME,
    ...fields,
  });
  const revisionOf = (
    n: number,
    revision: Omit<FakeManualJournalRevision, 'journalId'>,
  ): FakeManualJournalRevision => ({ journalId: manualJournalSeedId(n), ...revision });

  for (let n = 1; n <= 30; n += 1) {
    const month = 1 + ((n - 1) % 7);
    const day = 1 + ((n * 7) % 28);
    const date = `2026-${pad2(month)}-${pad2(day)}`;
    const amount = `${String(100 + n)}.00`;
    journals.push(
      journalOf(n, {
        status: 'POSTED',
        title: `Posted journal ${pad2(n)}`,
        narrative: 'Seeded posted journal',
        branchId: branches[(n - 1) % 3] ?? null,
        transactionDate: date,
        valueDate: date,
        postingDate: date,
        journalEntryId: journalEntrySeedId(n),
        entryNumber: String(1000 + n),
        rowVersion: 2,
        submittedBy: SEED_ACCOUNTANT,
        lines: [kes('DEBIT', '1000-1.2', amount), kes('CREDIT', '4000-1.2', amount)],
      }),
    );
  }

  for (const n of [31, 32]) {
    journals.push(
      journalOf(n, {
        status: 'CANCELLED',
        title: `Cancelled draft ${pad2(n)}`,
        narrative: 'Cancelled by its maker',
        rowVersion: 2,
        lines: [kes('DEBIT', '1000-1.2', '250.00'), kes('CREDIT', '4000-1.2', '250.00')],
      }),
    );
  }
  for (const n of [33, 34]) {
    journals.push(
      journalOf(n, {
        status: 'CANCELLED',
        title: `Stranded draft ${pad2(n)}`,
        narrative: 'Cancelled as stranded',
        statusReason: 'Maker left the organisation',
        rowVersion: 2,
        lines: [kes('DEBIT', '1000-1.2', '250.00'), kes('CREDIT', '4000-1.2', '250.00')],
      }),
    );
  }

  journals.push(
    journalOf(35, {
      title: 'Accrue August rent',
      narrative: 'Accrue August rent',
      postingDate: '2026-08-31',
      rowVersion: 3,
      lines: [kes('DEBIT', '5000-1.1', '150000.00'), kes('CREDIT', '2000-3.1', '150000.00')],
    }),
  );
  revisions.push(
    revisionOf(35, {
      revisionNumber: 1,
      replacedRowVersion: 1,
      title: 'Accrue rent',
      narrative: 'Accrue rent',
      externalReference: null,
      branchId: null,
      transactionDate: null,
      valueDate: null,
      postingDate: '2026-08-31',
      lines: [kes('DEBIT', '5000-1.1', '140000.00'), kes('CREDIT', '2000-3.1', '140000.00')],
      amendedBy: SEED_ACCOUNTANT,
      amendedAt: '2026-12-02T09:00:00Z',
    }),
    revisionOf(35, {
      revisionNumber: 2,
      replacedRowVersion: 2,
      title: 'Accrue August rent',
      narrative: 'Accrue August rent',
      externalReference: null,
      branchId: null,
      transactionDate: null,
      valueDate: null,
      postingDate: '2026-08-31',
      lines: [kes('DEBIT', '5000-1.1', '140000.00'), kes('CREDIT', '2000-3.1', '140000.00')],
      amendedBy: SEED_ACCOUNTANT,
      amendedAt: '2026-12-03T09:00:00Z',
    }),
  );

  journals.push(
    journalOf(36, {
      title: 'USD deposit received',
      narrative: 'USD deposit received',
      postingDate: '2026-09-07',
      lines: [
        usd('DEBIT', '1000-3.2', '1000.00', '129.5000000000', '129500.00'),
        kes('CREDIT', '4000-1.2', '129500.00'),
      ],
    }),
    journalOf(37, {
      title: 'USD fee awaiting rate',
      narrative: 'USD fee awaiting rate',
      postingDate: '2026-09-07',
      lines: [usd('DEBIT', '1000-3.2', '250.00'), kes('CREDIT', '2000-3.1', '32375.00')],
    }),
    journalOf(38, {
      title: 'Undated reclassification',
      narrative: 'Undated reclassification',
      lines: [kes('DEBIT', '5000-3.1', '1000.00'), kes('CREDIT', '5000-1.1', '1000.00')],
    }),
    journalOf(39, {
      title: 'Year-end reclassification',
      narrative: 'Year-end reclassification',
      postingDate: '2026-09-07',
      lines: [
        kes('DEBIT', '5000-1.1', '98765432109876543.21'),
        kes('CREDIT', '5000-3.1', '98765432109876543.21'),
      ],
    }),
    journalOf(40, {
      title: 'All roles draft',
      narrative: 'All roles draft',
      createdBy: SEED_ALL_ROLES,
      postingDate: '2026-09-07',
      lines: [kes('DEBIT', '1000-1.2', '500.00'), kes('CREDIT', '4000-1.2', '500.00')],
    }),
  );

  journals.push(
    journalOf(41, {
      status: 'PENDING_APPROVAL',
      title: 'Office supplies',
      narrative: 'Office supplies',
      postingDate: '2026-09-07',
      submittedBy: SEED_ACCOUNTANT,
      rowVersion: 3,
      lines: [kes('DEBIT', '5000-3.1', '12000.00'), kes('CREDIT', '1000-1.2', '12000.00')],
    }),
    journalOf(42, {
      status: 'PENDING_APPROVAL',
      branchId: IDS.headOffice,
      title: 'Head Office petty cash',
      narrative: 'Head Office petty cash',
      postingDate: '2026-09-07',
      submittedBy: SEED_ACCOUNTANT,
      rowVersion: 2,
      lines: [kes('DEBIT', '1000-2.2', '300.00'), kes('CREDIT', '1000-1.2', '300.00')],
    }),
    journalOf(43, {
      status: 'PENDING_APPROVAL',
      branchId: IDS.westlands,
      title: 'Westlands USD transfer',
      narrative: 'Westlands USD transfer',
      postingDate: '2026-09-07',
      submittedBy: SEED_ACCOUNTANT,
      rowVersion: 2,
      lines: [
        usd('DEBIT', '1000-3.2', '500.00', '129.5000000000', '64750.00'),
        kes('CREDIT', '1000-1.2', '64750.00'),
      ],
    }),
    journalOf(44, {
      status: 'PENDING_APPROVAL',
      title: 'August accrual correction',
      narrative: 'August accrual correction',
      postingDate: '2026-08-15',
      submittedBy: SEED_ACCOUNTANT,
      rowVersion: 2,
      lines: [kes('DEBIT', '5000-1.1', '2000.00'), kes('CREDIT', '2000-3.1', '2000.00')],
    }),
    journalOf(45, {
      status: 'PENDING_APPROVAL',
      title: 'All roles submission',
      narrative: 'All roles submission',
      createdBy: SEED_ALL_ROLES,
      submittedBy: SEED_ALL_ROLES,
      rowVersion: 2,
      lines: [kes('DEBIT', '5000-1.1', '700.00'), kes('CREDIT', '4000-1.2', '700.00')],
    }),
  );

  revisions.push(
    revisionOf(41, {
      revisionNumber: 1,
      replacedRowVersion: 1,
      title: 'Office supplies order',
      narrative: 'Office supplies order',
      externalReference: null,
      branchId: null,
      transactionDate: null,
      valueDate: null,
      postingDate: '2026-09-07',
      lines: [kes('DEBIT', '5000-3.1', '11000.00'), kes('CREDIT', '1000-1.2', '11000.00')],
      amendedBy: SEED_ACCOUNTANT,
      amendedAt: '2026-12-04T09:00:00Z',
    }),
  );

  return { journals, revisions };
}

/** Seeds the run's journals on its first manual-journal call (the fields are absent until then). */
function seedIfAbsent(state: RunState): void {
  if (state.manualJournals !== undefined) return;
  const seeded = seedLedger();
  state.manualJournals = seeded.journals;
  state.manualJournalRevisions = seeded.revisions;
  state.manualJournalSequence = 0;
  state.journalEntrySequence = 1000 + SEEDED_ENTRIES;
  seedLedgerIfAbsent(state, seeded.journals);
}

/** Seeds the run's manual journals and posted ledger (routes/journals.mts calls it on every route). */
export function ensureManualJournalsSeeded(state: RunState): void {
  seedIfAbsent(state);
}

/** The run's manual journals. */
export const journalsOf = (state: RunState): FakeManualJournal[] => {
  seedIfAbsent(state);
  return state.manualJournals ?? [];
};

const revisionsOf = (state: RunState): FakeManualJournalRevision[] => {
  seedIfAbsent(state);
  return state.manualJournalRevisions ?? [];
};

function journalOr404(state: RunState, id: string): FakeManualJournal {
  const journal = journalsOf(state).find((candidate) => candidate.id === id);
  if (journal === undefined) throw notFound();
  return journal;
}

// --- Wire shapes ------------------------------------------------------------------------------

const dateWire = (iso: string | null) => (iso === null ? null : wireOfIso(iso));

const lineWire = (state: RunState) => (line: FakeManualJournalLine, index: number) => ({
  line_number: index + 1,
  account_id: line.accountId,
  ...lineAccountWire(state, line.accountId),
  side: line.side,
  amount: line.amount,
  currency_code: line.currencyCode,
  narrative: line.narrative,
  functional_per_unit_rate: line.functionalPerUnitRate,
  functional_amount: line.functionalAmount,
  settles_at_carrying: line.settlesAtCarrying ?? false,
});

/** `ManualJournalSummaryResponse`: a list item, with no lines. */
const summaryWire = (access: AccessContext, journal: FakeManualJournal) => ({
  id: journal.id,
  status: journal.status,
  title: journal.title,
  narrative: journal.narrative,
  external_reference: journal.externalReference,
  branch_id: journal.branchId,
  transaction_date: dateWire(journal.transactionDate),
  value_date: dateWire(journal.valueDate),
  posting_date: dateWire(journal.postingDate),
  status_reason: journal.statusReason,
  journal_entry_id: journal.journalEntryId,
  row_version: journal.rowVersion,
  created_by: actorRef(access, access.organisation.id, journal.createdBy),
  submitted_by: actorRef(access, access.organisation.id, journal.submittedBy),
  // Its approver is who posted it.
  approved_by: actorRef(
    access,
    access.organisation.id,
    access.state.journalEntries?.find(({ id }) => id === journal.journalEntryId)?.postedBy,
  ),
});

/** `ManualJournalResponse`: the summary with its lines. */
const journalWire = (access: AccessContext, journal: FakeManualJournal) => ({
  ...summaryWire(access, journal),
  functional_currency_code: access.organisation.baseCurrencyCode,
  lines: journal.lines.map(lineWire(access.state)),
});

/** `ManualJournalRevisionResponse`. */
const revisionWire = (state: RunState, revision: FakeManualJournalRevision) => ({
  revision_number: revision.revisionNumber,
  replaced_row_version: revision.replacedRowVersion,
  title: revision.title,
  narrative: revision.narrative,
  external_reference: revision.externalReference,
  branch_id: revision.branchId,
  transaction_date: dateWire(revision.transactionDate),
  value_date: dateWire(revision.valueDate),
  posting_date: dateWire(revision.postingDate),
  lines: revision.lines.map(lineWire(state)),
  amended_by: revision.amendedBy,
  amended_at: revision.amendedAt,
});

// --- Problems ---------------------------------------------------------------------------------

const invalidJson = () => problem(400, 'invalid_json', 'Malformed request body.');
const invalidParameter = (detail: string) => problem(400, 'invalid_parameter', detail);
const validationFailed = (violations: Violation[]) =>
  problem(400, 'validation_failed', 'Validation failed.', violations);
const notFound = () =>
  problem(404, 'accounting.manual_journal_not_found', 'Manual journal not found.');
const notTheMaker = () =>
  problem(
    403,
    'accounting.manual_journal_not_the_maker',
    'Only the author can change this journal.',
  );
const selfApproval = () =>
  problem(403, 'accounting.manual_journal_self_approval', 'You cannot approve this journal.');
const branchMismatch = () =>
  problem(
    403,
    'accounting.manual_journal_branch_mismatch',
    'Approve this journal from a session on its branch.',
  );
const notEditable = () =>
  problem(409, 'accounting.manual_journal_not_editable', 'Only a draft can be edited.');
const stale = () =>
  problem(409, 'accounting.manual_journal_stale', 'The journal changed since it was read.');
const transitionNotAllowed = () =>
  problem(
    409,
    'accounting.manual_journal_transition_not_allowed',
    'The transition is not allowed.',
  );
const reasonRequired = (detail: string) =>
  problem(422, 'accounting.manual_journal_reason_required', detail);
const reasonTooLong = (code: string) =>
  problem(422, code, 'The reason is longer than 500 characters.');
const linesInvalid = () =>
  problem(422, 'accounting.manual_journal_lines_invalid', 'A journal has 2 to 200 lines.');
const externalReferenceInvalid = () =>
  problem(
    422,
    'accounting.manual_journal_external_reference_invalid',
    'The external reference is not valid.',
  );
const notPostable = () =>
  problem(422, 'accounting.account_not_postable', 'An account cannot take manual postings.');
const currencyMismatch = () =>
  problem(
    422,
    'accounting.leg_currency_not_account_currency',
    "A line's currency is not its account's currency.",
  );
const notPositive = () =>
  problem(422, 'accounting.amount_not_positive', 'An amount must be positive.');
const precisionExceeded = () =>
  problem(
    422,
    'accounting.amount_precision_exceeded',
    'An amount has more decimal places than its currency allows.',
  );
const rateRequired = () =>
  problem(
    422,
    'accounting.exchange_rate_required',
    'A foreign-currency line needs its exchange rate and functional amount.',
  );
const rateInvalid = () =>
  problem(
    422,
    'accounting.exchange_rate_invalid',
    'A line in the functional currency takes a rate of 1.',
  );
const functionalMismatch = () =>
  problem(
    422,
    'accounting.functional_amount_mismatch',
    'The functional amount does not equal the amount times the rate.',
  );
const roundsToZero = () =>
  problem(
    422,
    'accounting.functional_amount_rounds_to_zero',
    'The functional amount rounds to zero.',
  );
const unbalanced = () =>
  problem(422, 'accounting.unbalanced_posting', 'Debits and credits must be equal.');
const branchNotInOrganisation = () =>
  problem(422, 'accounting.branch_not_in_organisation', 'The branch is not in this organisation.');
const reportRangeInvalid = () =>
  problem(422, 'accounting.report_range_invalid', 'The end date is before the start date.');
const historyPageInvalid = () =>
  problem(422, 'accounting.history_page_invalid', 'The page or size is out of range.');
const postingDateInFuture = () =>
  problem(422, 'accounting.posting_date_in_future', 'The posting date is after the business date.');
const fiscalPeriodNotFound = () =>
  problem(409, 'accounting.fiscal_period_not_found', 'No fiscal period covers the posting date.');
const fiscalPeriodNotYetOpen = () =>
  problem(409, 'accounting.fiscal_period_not_yet_open', 'The fiscal period is not open yet.');
const fiscalPeriodClosed = () =>
  problem(409, 'accounting.fiscal_period_closed', 'The fiscal period is closed.');
const fiscalPeriodLocked = () =>
  problem(409, 'accounting.fiscal_period_locked', 'The fiscal period is locked.');
const businessDateUnavailable = () =>
  problem(409, 'accounting.business_date_unavailable', 'The business date is not available.');
const draftCancelReasonRequired = () =>
  problem(
    422,
    'accounting.draft_cancel_reason_required',
    'A reason is required to cancel a draft.',
  );
const draftCancelReasonTooLong = () =>
  problem(422, 'accounting.draft_cancel_reason_too_long', 'The reason is too long.');

// --- Parsing and checks -----------------------------------------------------------------------

function manualJournalAccess(context: RouteContext): AccessContext {
  const access = requireContext(context);
  requireTenantContext(access);
  return access;
}

function idParam(context: RouteContext): string {
  const id = context.params.journal_id ?? '';
  if (!UUID.test(id)) throw invalidParameter('The journal id is not valid.');
  return id.toLowerCase();
}

/** A required body value: absent or `null` is `validation_failed` (`@NotNull`). */
function requiredValue(value: unknown, field: string): unknown {
  if (value === undefined || value === null) {
    throw validationFailed([{ field, code: 'NotNull', message: 'must not be null' }]);
  }
  return value;
}

function arrayOf(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw invalidJson();
  return value;
}

/** A title or narrative: blank is the reason-required refusal, over its limit a `validation_failed`. */
function textOf(value: unknown, field: 'title' | 'narrative', max: number): string {
  if (typeof value !== 'string') throw invalidJson();
  if (value.trim() === '') {
    throw reasonRequired('A manual journal needs a title and a reason.');
  }
  if (Array.from(value).length > max) {
    throw validationFailed([
      { field, code: 'Size', message: `size must be at most ${String(max)}` },
    ]);
  }
  return value;
}

/** An external reference: blank or over 100 characters is refused; an absent one is `null`. */
function externalReferenceOf(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw invalidJson();
  if (value.trim() === '' || Array.from(value).length > EXTERNAL_REFERENCE_MAX) {
    throw externalReferenceInvalid();
  }
  return value;
}

/** A branch id in the organisation, or `null` for tenant level. */
function branchOf(access: AccessContext, value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || !UUID.test(value)) throw invalidJson();
  const id = value.toLowerCase();
  const known = access.state.branches.some(
    (branch) => branch.id === id && branch.organisationId === access.organisation.id,
  );
  if (!known) throw branchNotInOrganisation();
  return id;
}

/** A wire date (`dd-MM-yyyy`) as ISO; an ISO date or anything else is `invalid_json`. */
function dateOf(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw invalidJson();
  const iso = isoOfWire(value);
  if (iso === null) throw invalidJson();
  return iso;
}

/** A line as the body shapes it, before any check against the chart. */
interface LineInput {
  side: string;
  accountId: string;
  amount: string;
  currencyCode: string;
  narrative: string | null;
  rate: string | null;
  functional: string | null;
  settles: boolean;
}

const settlementNotReducing = () =>
  problem(
    422,
    'accounting.settlement_not_reducing',
    'A settlement line names a foreign monetary account.',
  );
const settlementNotCombined = () =>
  problem(
    422,
    'accounting.settlement_lines_not_combined',
    'An account takes one settlement line in a journal.',
  );
const realisedAccountMissing = () =>
  problem(
    422,
    'accounting.fx_realised_account_missing',
    'A settlement needs an account designated FX_REALISED.',
  );

function patternOf(value: unknown, pattern: RegExp, field: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw invalidJson();
  if (!pattern.test(value)) {
    throw validationFailed([{ field, code: 'Pattern', message: 'does not match the pattern' }]);
  }
  return value;
}

function settlesOf(value: unknown): boolean {
  if (value === undefined) return false;
  if (typeof value !== 'boolean') throw invalidJson();
  return value;
}

/** `ManualJournalLineConversion`'s settlement rules, asked before the lines' currencies. */
function requireSettlements(access: AccessContext, inputs: readonly LineInput[]): void {
  const flagged = inputs.filter((input) => input.settles);
  if (flagged.length === 0) return;
  const chart = chartOf(access.state);
  for (const input of flagged) {
    const account = chart.find((candidate) => candidate.id === input.accountId);
    if (
      account?.isMonetary !== true ||
      account.currencyCode === access.organisation.baseCurrencyCode
    ) {
      throw settlementNotReducing();
    }
  }
  if (new Set(flagged.map((input) => input.accountId)).size < flagged.length) {
    throw settlementNotCombined();
  }
  if (!chart.some((a) => a.designation === 'FX_REALISED' && a.status === 'ACTIVE')) {
    throw realisedAccountMissing();
  }
}

function lineInputOf(row: unknown, index: number): LineInput {
  if (typeof row !== 'object' || row === null || Array.isArray(row)) throw invalidJson();
  const body = objectBody(row, LINE_KEYS);
  const at = (name: string) => `lines[${String(index)}].${name}`;

  const side = requiredValue(body.side, at('side'));
  if (typeof side !== 'string' || !SIDES.includes(side)) throw invalidJson();
  const account = requiredValue(body.account_id, at('account_id'));
  if (typeof account !== 'string' || !UUID.test(account)) throw invalidJson();
  const amount = requiredValue(body.amount, at('amount'));
  if (typeof amount !== 'string') throw invalidJson();
  if (!AMOUNT_PATTERN.test(amount)) {
    throw validationFailed([{ field: at('amount'), code: 'Pattern', message: 'is not a decimal' }]);
  }
  const currency = requiredValue(body.currency_code, at('currency_code'));
  if (typeof currency !== 'string') throw invalidJson();
  if (!CURRENCY_PATTERN.test(currency)) {
    throw validationFailed([
      { field: at('currency_code'), code: 'Pattern', message: 'must match "^[A-Z]{3}$"' },
    ]);
  }
  const narrative = lineNarrativeOf(body.narrative, at('narrative'));

  return {
    side,
    accountId: account.toLowerCase(),
    amount,
    currencyCode: currency,
    narrative,
    rate: patternOf(body.functional_per_unit_rate, RATE_PATTERN, at('functional_per_unit_rate')),
    functional: patternOf(body.functional_amount, FUNCTIONAL_PATTERN, at('functional_amount')),
    settles: settlesOf(body.settles_at_carrying),
  };
}

/** The line's account, open to manual posting (`requireManualPostable`). */
function requirePostable(access: AccessContext, input: LineInput): FakeGlAccount {
  const account = chartOf(access.state).find((candidate) => candidate.id === input.accountId);
  if (
    account?.status !== 'ACTIVE' ||
    account.usage !== 'POSTABLE' ||
    !account.manualPostingAllowed ||
    account.isControlAccount
  ) {
    throw notPostable();
  }
  return account;
}

/**
 * One line against the chart and the functional currency (`ManualJournalService`, `LegConversionPolicy`).
 * `final` (a submission or an approval) refuses a foreign line that has no conversion yet.
 */
function lineOf(access: AccessContext, input: LineInput, final: boolean): FakeManualJournalLine {
  const account = requirePostable(access, input);
  if (input.currencyCode !== account.currencyCode) throw currencyMismatch();
  const amount = decOf(input.amount);
  if (amount.units <= ZERO) throw notPositive();
  if (strippedScale(input.amount) > minorOf(input.currencyCode)) throw precisionExceeded();

  const functional = access.organisation.baseCurrencyCode;
  const base = {
    accountId: input.accountId,
    side: input.side,
    amount: atStorageScale(input.amount),
    currencyCode: input.currencyCode,
    narrative: input.narrative,
    settlesAtCarrying: input.settles,
  };
  if (input.currencyCode === functional) {
    if (input.rate !== null && compareDec(decOf(input.rate), ONE) !== 0) throw rateInvalid();
    if (input.functional !== null && compareDec(decOf(input.functional), amount) !== 0) {
      throw functionalMismatch();
    }
    return {
      ...base,
      functionalPerUnitRate: '1.0000000000',
      functionalAmount: atStorageScale(input.amount),
    };
  }

  if ((input.rate === null) !== (input.functional === null)) throw rateRequired();
  if (input.rate === null || input.functional === null) {
    if (final) throw rateRequired();
    return { ...base, functionalPerUnitRate: null, functionalAmount: null };
  }
  const rounded = roundHalfEven(multiplyDec(amount, decOf(input.rate)), minorOf(functional));
  if (rounded.units === ZERO) throw roundsToZero();
  if (compareDec(rounded, decOf(input.functional)) !== 0) throw functionalMismatch();
  return {
    ...base,
    functionalPerUnitRate: input.rate,
    functionalAmount: atStorageScale(input.functional),
  };
}

/**
 * The lines of a create or an amend: 2 to 200 (`ManualJournalPolicy`), each shaped then checked. An
 * amend replaces the whole set, so every line is checked again.
 */
function linesOf(
  access: AccessContext,
  rows: readonly unknown[],
  final: boolean,
): FakeManualJournalLine[] {
  if (rows.length < MIN_LINES || rows.length > MAX_LINES) throw linesInvalid();
  const inputs = rows.map((row, index) => lineInputOf(row, index));
  for (const input of inputs) requirePostable(access, input);
  requireSettlements(access, inputs);
  return inputs.map((input) => lineOf(access, input, final));
}

/** Submission and approval need a functional amount on every line (`exchange_rate_required`). */
function requireConverted(lines: readonly FakeManualJournalLine[]): void {
  if (lines.some((line) => line.functionalAmount === null)) throw rateRequired();
}

/**
 * The balance (`ManualJournalPolicy.requireBalanced`): the functional debit and credit totals are
 * equal. Checked only when every line carries a functional amount, as the server does on a draft.
 */
function requireBalanced(lines: readonly FakeManualJournalLine[]): void {
  const known = lines.flatMap((line) =>
    line.functionalAmount === null
      ? []
      : [{ side: line.side, value: decOf(line.functionalAmount) }],
  );
  if (known.length < lines.length) return;
  const total = (side: string) =>
    sumOf(known.filter((entry) => entry.side === side).map((entry) => entry.value));
  if (compareDec(total('DEBIT'), total('CREDIT')) !== 0) throw unbalanced();
}

function reasonLength(reason: string | null, code: string): void {
  if (reason !== null && Array.from(reason).length > REASON_MAX) throw reasonTooLong(code);
}

function requireStatus(journal: FakeManualJournal, status: string): void {
  if (journal.status !== status) throw transitionNotAllowed();
}

function bump(journal: FakeManualJournal, status: string, reason: string | null): void {
  journal.status = status;
  journal.statusReason = reason;
  journal.rowVersion += 1;
  journal.updatedAt = new Date().toISOString();
}

// --- Create and amend -------------------------------------------------------------------------

function createJournal(
  state: RunState,
  access: AccessContext,
  body: Record<string, unknown>,
): FakeManualJournal {
  const title = textOf(requiredValue(body.title, 'title'), 'title', TITLE_MAX);
  const narrative = textOf(requiredValue(body.narrative, 'narrative'), 'narrative', NARRATIVE_MAX);
  const externalReference = externalReferenceOf(body.external_reference);
  const branchId =
    body.branch_id === undefined ? access.claims.branchId : branchOf(access, body.branch_id);
  const transactionDate = dateOf(body.transaction_date);
  const valueDate = dateOf(body.value_date);
  const postingDate = dateOf(body.posting_date);
  const lines = linesOf(access, arrayOf(requiredValue(body.lines, 'lines')), false);
  requireBalanced(lines);

  const journals = journalsOf(state);
  const sequence = (state.manualJournalSequence ?? 0) + 1;
  state.manualJournalSequence = sequence;
  const now = new Date().toISOString();
  const journal: FakeManualJournal = {
    id: `e8000000-0000-4000-8001-${pad12(sequence)}`,
    status: 'DRAFT',
    title,
    narrative,
    externalReference,
    branchId,
    transactionDate,
    valueDate,
    postingDate,
    statusReason: null,
    journalEntryId: null,
    rowVersion: 1,
    lines,
    createdBy: access.claims.userId,
    createdAt: now,
    updatedAt: now,
  };
  journals.push(journal);
  return journal;
}

/** A line's narrative: absent or `null` is `null`; over 500 characters is `validation_failed`. */
function lineNarrativeOf(value: unknown, field: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw invalidJson();
  if (Array.from(value).length > NARRATIVE_MAX) {
    throw validationFailed([
      { field, code: 'Size', message: `size must be at most ${String(NARRATIVE_MAX)}` },
    ]);
  }
  return value;
}

/** The amend's changes, each only when its key is in the body (an explicit `null` clears). */
interface JournalHeader {
  title: string;
  narrative: string;
  externalReference: string | null;
  branchId: string | null;
  transactionDate: string | null;
  valueDate: string | null;
  postingDate: string | null;
}

function amendJournal(
  state: RunState,
  access: AccessContext,
  journal: FakeManualJournal,
  body: Record<string, unknown>,
  rowVersion: number,
): unknown {
  if (journal.createdBy !== access.claims.userId) throw notTheMaker();
  if (journal.status !== 'DRAFT') throw notEditable();
  if (rowVersion !== journal.rowVersion) throw stale();

  const changes: Partial<JournalHeader> = {};
  if (body.title !== undefined) changes.title = textOf(body.title, 'title', TITLE_MAX);
  if (body.narrative !== undefined) {
    changes.narrative = textOf(body.narrative, 'narrative', NARRATIVE_MAX);
  }
  if (body.external_reference !== undefined) {
    changes.externalReference = externalReferenceOf(body.external_reference);
  }
  if (body.branch_id !== undefined) changes.branchId = branchOf(access, body.branch_id);
  if (body.transaction_date !== undefined) changes.transactionDate = dateOf(body.transaction_date);
  if (body.value_date !== undefined) changes.valueDate = dateOf(body.value_date);
  if (body.posting_date !== undefined) changes.postingDate = dateOf(body.posting_date);
  const lines =
    body.lines === undefined ? journal.lines : linesOf(access, arrayOf(body.lines), false);
  requireBalanced(lines);

  const revisions = revisionsOf(state);
  revisions.push({
    journalId: journal.id,
    revisionNumber: revisions.filter((candidate) => candidate.journalId === journal.id).length + 1,
    replacedRowVersion: journal.rowVersion,
    title: journal.title,
    narrative: journal.narrative,
    externalReference: journal.externalReference,
    branchId: journal.branchId,
    transactionDate: journal.transactionDate,
    valueDate: journal.valueDate,
    postingDate: journal.postingDate,
    lines: journal.lines.map((line) => ({ ...line })),
    amendedBy: access.claims.userId,
    amendedAt: new Date().toISOString(),
  });

  Object.assign(journal, changes, {
    lines,
    rowVersion: journal.rowVersion + 1,
    updatedAt: new Date().toISOString(),
  });
  return journalWire(access, journal);
}

// --- Transitions ------------------------------------------------------------------------------

type Act = (
  access: AccessContext,
  journal: FakeManualJournal,
  reason: string | null,
  state: RunState,
) => void;

/** One of the reason-carrying transitions: its gate, the record, then `act` (which checks and moves). */
function transition(verb: string, permission: string, act: Act): Route {
  return route(
    'POST',
    `/api/v1/accounting/manual-journals/:journal_id/${verb}`,
    async (context) => {
      const access = manualJournalAccess(context);
      requireAuthority(access, [permission]);
      requirePermission(access, permission);
      const journal = journalOr404(context.state, idParam(context));
      const raw = await readBody(context.req);
      const body = raw === undefined ? {} : objectBody(raw, ['reason']);
      const reason = stringField(body, 'reason', { required: false });
      sendIdempotent(context, body, () => {
        act(access, journal, reason, context.state);
        return journalWire(access, journal);
      });
    },
  );
}

function approveJournal(
  state: RunState,
  access: AccessContext,
  journal: FakeManualJournal,
  reason: string | null,
): unknown {
  reasonLength(reason, 'accounting.reason_too_long');
  requireStatus(journal, 'PENDING_APPROVAL');
  const actor = access.claims.userId;
  if (journal.createdBy === actor || journal.submittedBy === actor) throw selfApproval();
  if (journal.branchId !== null && journal.branchId !== access.claims.branchId) {
    throw branchMismatch();
  }
  const today = businessDateOf(state, access.organisation.id);
  if (today === null) throw businessDateUnavailable();
  // The approver's limit is judged before the posting's own checks (ManualJournalService: under the
  // draft's lock, after the maker and branch checks, before the engine posts).
  requireWithinLimit(
    access,
    'JOURNAL_APPROVE',
    functionalDebitTotal(journal.lines),
    access.organisation.baseCurrencyCode,
    today,
  );
  const posting = journal.postingDate ?? today;
  if (posting > today) throw postingDateInFuture();
  if (posting < today) requirePermission(access, 'journal.post_prior_period');
  const period = fiscalPeriodCovering(state, posting);
  if (period === undefined) throw fiscalPeriodNotFound();
  if (period.status === 'FUTURE') throw fiscalPeriodNotYetOpen();
  if (period.status === 'CLOSED') throw fiscalPeriodClosed();
  if (period.status === 'LOCKED') throw fiscalPeriodLocked();
  requireConverted(journal.lines);
  requireRatesWithinTolerance(
    state,
    access.organisation.baseCurrencyCode,
    journal.lines.map((line) => ({
      currencyCode: line.currencyCode,
      rate: line.functionalPerUnitRate,
    })),
    posting,
  );
  requireBalanced(journal.lines);

  journal.transactionDate ??= today;
  journal.valueDate ??= today;
  journal.postingDate = posting;
  const { id: entryId, entryNumber } = recordManualPosting(state, journal, actor, today);
  journal.journalEntryId = entryId;
  journal.entryNumber = entryNumber;
  bump(journal, 'POSTED', journal.statusReason);
  return {
    manual_journal: journalWire(access, journal),
    journal_entry_id: entryId,
    entry_number: entryNumber,
    business_date: wireOfIso(today),
    line_count: journal.lines.length,
  };
}

function businessDateOf(state: RunState, organisationId: string): string | null {
  const row = state.businessDates.find((candidate) => candidate.organisationId === organisationId);
  return row === undefined ? null : isoOfWire(row.date);
}

// --- Routes -----------------------------------------------------------------------------------

/** The rate this fake carries every foreign balance at, so that a settlement realises something. */
const CARRYING_RATE = decOf('130');

/** Runs a check, or answers what it refused with. */
function refusalOf(check: () => void): { code: string; detail: string }[] {
  try {
    check();
    return [];
  } catch (error) {
    if (!(error instanceof ProblemError)) throw error;
    return [{ code: error.problem.code, detail: error.problem.detail }];
  }
}

/** Where the journal would post: its date, then the period (`ManualJournalPreviewService`). */
function requirePlace(state: RunState, access: AccessContext, journal: FakeManualJournal): void {
  const today = businessDateOf(state, access.organisation.id);
  if (today === null) throw businessDateUnavailable();
  const posting = journal.postingDate ?? today;
  if (posting > today) throw postingDateInFuture();
  const period = fiscalPeriodCovering(state, posting);
  if (period === undefined) throw fiscalPeriodNotFound();
  if (period.status === 'FUTURE') throw fiscalPeriodNotYetOpen();
  if (period.status === 'CLOSED') throw fiscalPeriodClosed();
  if (period.status === 'LOCKED') throw fiscalPeriodLocked();
}

function requireSettled(state: RunState, access: AccessContext, journal: FakeManualJournal): void {
  requireConverted(journal.lines);
  const currency = access.organisation.baseCurrencyCode;
  requireRatesWithinTolerance(
    state,
    currency,
    journal.lines.map((line) => ({
      currencyCode: line.currencyCode,
      rate: line.functionalPerUnitRate,
    })),
    journal.postingDate ?? businessDateOf(state, access.organisation.id) ?? '',
  );
  requireBalanced(journal.lines);
}

const decText = (value: Dec): string => {
  const digits = String(value.units).padStart(value.scale + 1, '0');
  return atStorageScale(
    value.scale === 0 ? digits : `${digits.slice(0, -value.scale)}.${digits.slice(-value.scale)}`,
  );
};

/** The journal's lines as posting would write them: a settlement at its carried value, and its gain. */
function previewWire(state: RunState, access: AccessContext, journal: FakeManualJournal) {
  const currency = access.organisation.baseCurrencyCode;
  const minor = minorOf(currency);
  const problems = [
    ...refusalOf(() => {
      requirePlace(state, access, journal);
    }),
    ...refusalOf(() => {
      requireSettled(state, access, journal);
    }),
  ];
  const settled = problems.length === 0;
  const plain = journal.lines.map(lineWire(state));
  const realised = chartOf(state).find((account) => account.designation === 'FX_REALISED');
  type PreviewLine = (typeof plain)[number] & {
    market_functional_amount: string | null;
    added_on_posting: boolean;
  };
  const lines = plain.flatMap((line): PreviewLine[] => {
    const base = { ...line, market_functional_amount: null, added_on_posting: false };
    if (!settled || !line.settles_at_carrying || line.functional_amount === null || !realised) {
      return [base];
    }
    const market = decOf(line.functional_amount);
    const carried = roundHalfEven(multiplyDec(decOf(line.amount), CARRYING_RATE), minor);
    const gap = compareDec(market, carried);
    const restated = {
      ...base,
      functional_amount: decText(carried),
      market_functional_amount: line.functional_amount,
    };
    if (gap === 0) return [restated];
    const at = roundHalfEven(market, minor).units - carried.units;
    const difference = decText({ units: at < ZERO ? -at : at, scale: minor });
    return [
      restated,
      {
        ...base,
        account_id: realised.id,
        ...lineAccountWire(state, realised.id),
        // What balances the line once it is restated.
        side: gap > 0 ? line.side : line.side === 'DEBIT' ? 'CREDIT' : 'DEBIT',
        amount: difference,
        currency_code: currency,
        narrative: null,
        functional_per_unit_rate: '1.0000000000',
        functional_amount: difference,
        settles_at_carrying: false,
        added_on_posting: true,
      },
    ];
  });
  // The platform appends what posting adds after the entered lines.
  lines.sort((a, b) => Number(a.added_on_posting) - Number(b.added_on_posting));
  const total = (side: string) =>
    settled
      ? decText(
          sumOf(
            lines
              .filter((line) => line.side === side)
              .map((line) => decOf(line.functional_amount ?? '0')),
          ),
        )
      : null;
  return {
    functional_currency_code: currency,
    lines: lines.map((line, index) => ({ ...line, line_number: index + 1 })),
    total_debit_functional: total('DEBIT'),
    total_credit_functional: total('CREDIT'),
    problems,
  };
}

/** The list's `size` (default 25, 1 to 100; anything else is `invalid_parameter`). */
function listSizeOf(query: URLSearchParams): number {
  const raw = query.get('size');
  if (raw === null) return DEFAULT_PAGE_SIZE;
  const size = /^[0-9]+$/.test(raw) ? Number(raw) : Number.NaN;
  if (!(size >= 1 && size <= 100)) throw invalidParameter('The size must be from 1 to 100.');
  return size;
}

/** A `dd-MM-yyyy` window bound as ISO, or null when absent. */
function windowBoundOf(raw: string | null, name: string): string | null {
  if (raw === null) return null;
  const iso = isoOfWire(raw);
  if (iso === null) {
    throw invalidParameter(`The ${name} parameter must be a date as dd-MM-yyyy.`);
  }
  return iso;
}

/** A whole number query value (`page`, `size`), or the fallback when absent. */
function wholeOf(query: URLSearchParams, name: string, fallback: number): number {
  const raw = query.get(name);
  if (raw === null) return fallback;
  if (!/^-?[0-9]+$/.test(raw)) throw invalidParameter(`The ${name} must be a whole number.`);
  return Number(raw);
}

export const manualJournalRoutes: readonly Route[] = [
  route('GET', '/api/v1/accounting/manual-journals', (context) => {
    const access = manualJournalAccess(context);
    requireAuthority(access, ['journal.view']);
    requirePermission(access, 'journal.view');
    const { query } = context;
    const size = listSizeOf(query);
    const status = query.get('status');
    if (status !== null && !STATUSES.includes(status)) {
      throw invalidParameter('The status is not valid.');
    }
    const branchId = query.get('branch_id');
    if (branchId !== null && !UUID.test(branchId)) {
      throw invalidParameter('The branch_id parameter must be a uuid.');
    }
    const search = query.get('q')?.trim().toLowerCase();
    if (search !== undefined && (search.length < 1 || Array.from(search).length > 100)) {
      throw invalidParameter('The search text must be 1 to 100 characters.');
    }
    const cursor = query.get('cursor');
    if (cursor !== null && !UUID.test(cursor)) throw invalidParameter('The cursor is not valid.');
    const from = windowBoundOf(query.get('from'), 'from');
    const to = windowBoundOf(query.get('to'), 'to');
    if (from !== null && to !== null && to < from) throw reportRangeInvalid();

    // A date window excludes a draft with no posting date.
    const matching = journalsOf(context.state)
      .filter((journal) => status === null || journal.status === status)
      .filter((journal) => branchId === null || journal.branchId === branchId.toLowerCase())
      .filter(
        (journal) =>
          search === undefined ||
          journal.title.toLowerCase().includes(search) ||
          (journal.externalReference?.toLowerCase().startsWith(search) ?? false),
      )
      .filter(
        (journal) =>
          (from === null && to === null) ||
          (journal.postingDate !== null &&
            (from === null || journal.postingDate >= from) &&
            (to === null || journal.postingDate <= to)),
      )
      .sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
    const after =
      cursor === null ? matching : matching.filter((journal) => journal.id < cursor.toLowerCase());
    const items = after.slice(0, size);
    const last = items[items.length - 1];
    sendNamed(context, {
      items: items.map((journal) => summaryWire(access, journal)),
      next_cursor: items.length === size && last !== undefined ? last.id : null,
      page_size: size,
    });
  }),

  route('GET', '/api/v1/accounting/manual-journals/:journal_id', (context) => {
    const access = manualJournalAccess(context);
    requireAuthority(access, ['journal.view']);
    requirePermission(access, 'journal.view');
    sendNamed(context, journalWire(access, journalOr404(context.state, idParam(context))));
  }),

  route('GET', '/api/v1/accounting/manual-journals/:journal_id/preview', (context) => {
    const access = manualJournalAccess(context);
    requireAuthority(access, ['journal.view']);
    requirePermission(access, 'journal.view');
    const journal = journalOr404(context.state, idParam(context));
    if (!['DRAFT', 'PENDING_APPROVAL'].includes(journal.status)) throw transitionNotAllowed();
    sendJson(context.res, 200, previewWire(context.state, access, journal));
  }),

  route('GET', '/api/v1/accounting/manual-journals/:journal_id/revisions', (context) => {
    const access = manualJournalAccess(context);
    requireAuthority(access, ['journal.view']);
    requirePermission(access, 'journal.view');
    const journal = journalOr404(context.state, idParam(context));
    const number = wholeOf(context.query, 'page', 0);
    const size = wholeOf(context.query, 'size', DEFAULT_REVISION_PAGE_SIZE);
    if (number < 0 || size < 1 || size > 100) throw historyPageInvalid();
    const all = revisionsOf(context.state)
      .filter((revision) => revision.journalId === journal.id)
      .sort((a, b) => a.revisionNumber - b.revisionNumber);
    const start = number * size;
    sendNamed(context, {
      items: all
        .slice(start, start + size)
        .map((revision) => revisionWire(context.state, revision)),
      page: {
        number,
        size,
        total_items: all.length,
        total_pages: Math.ceil(all.length / size),
        has_next: start + size < all.length,
        has_previous: number > 0,
      },
    });
  }),

  route('POST', '/api/v1/accounting/manual-journals', async (context) => {
    const access = manualJournalAccess(context);
    requireAuthority(access, ['journal.create_manual']);
    requirePermission(access, 'journal.create_manual');
    const body = objectBody(await readBody(context.req), CREATE_KEYS);
    sendIdempotent(
      context,
      body,
      () => {
        const created = createJournal(context.state, access, body);
        context.res.setHeader('Location', `/api/v1/accounting/manual-journals/${created.id}`);
        return journalWire(access, created);
      },
      201,
    );
  }),

  route('PATCH', '/api/v1/accounting/manual-journals/:journal_id', async (context) => {
    const access = manualJournalAccess(context);
    requireAuthority(access, ['journal.create_manual']);
    requirePermission(access, 'journal.create_manual');
    const body = objectBody(await readBody(context.req), AMEND_KEYS);
    // A null is refused by the JSON layer for the three non-clearable fields (contract D.3).
    for (const key of ['title', 'narrative', 'lines']) {
      if (body[key] === null) throw invalidJson();
    }
    const version = body.row_version;
    if (version === undefined || version === null) {
      throw validationFailed([
        { field: 'row_version', code: 'NotNull', message: 'must not be null' },
      ]);
    }
    if (typeof version !== 'number') throw invalidJson();
    if (!Number.isInteger(version) || version < 0) {
      throw validationFailed([
        { field: 'row_version', code: 'Min', message: 'must be at least 0' },
      ]);
    }
    if (Object.keys(body).every((key) => key === 'row_version')) {
      throw problem(400, 'validation_failed', 'At least one field is required.');
    }
    const journal = journalOr404(context.state, idParam(context));
    sendIdempotent(context, body, () =>
      amendJournal(context.state, access, journal, body, version),
    );
  }),

  transition('submit', 'journal.submit', (access, journal, reason, state) => {
    if (journal.createdBy !== access.claims.userId) throw notTheMaker();
    requireStatus(journal, 'DRAFT');
    requireConverted(journal.lines);
    // At the draft's posting date, else the business date; with neither the platform skips it.
    const postingDate = journal.postingDate ?? businessDateOf(state, access.organisation.id);
    if (postingDate !== null) {
      requireRatesWithinTolerance(
        state,
        access.organisation.baseCurrencyCode,
        journal.lines.map((line) => ({
          currencyCode: line.currencyCode,
          rate: line.functionalPerUnitRate,
        })),
        postingDate,
      );
    }
    requireBalanced(journal.lines);
    reasonLength(reason, 'accounting.reason_too_long');
    bump(journal, 'PENDING_APPROVAL', reason);
    journal.submittedBy = access.claims.userId;
  }),

  route('POST', '/api/v1/accounting/manual-journals/:journal_id/approve', async (context) => {
    const access = manualJournalAccess(context);
    requireAuthority(access, ['journal.approve']);
    requirePermission(access, 'journal.approve');
    const journal = journalOr404(context.state, idParam(context));
    const raw = await readBody(context.req);
    const body = raw === undefined ? {} : objectBody(raw, ['reason']);
    const reason = stringField(body, 'reason', { required: false });
    sendIdempotent(context, body, () => approveJournal(context.state, access, journal, reason));
  }),

  transition('reject', 'journal.approve', (_access, journal, reason) => {
    requireStatus(journal, 'PENDING_APPROVAL');
    if (reason === null || reason.trim() === '') {
      throw reasonRequired('A reason is required to reject a journal.');
    }
    reasonLength(reason, 'accounting.reason_too_long');
    bump(journal, 'DRAFT', reason);
  }),

  transition('cancel', 'journal.create_manual', (access, journal, reason) => {
    if (journal.createdBy !== access.claims.userId) throw notTheMaker();
    requireStatus(journal, 'DRAFT');
    reasonLength(reason, 'accounting.reason_too_long');
    bump(journal, 'CANCELLED', reason);
  }),

  transition('cancel-stranded', 'accounting_draft.cancel', (_access, journal, reason) => {
    if (reason === null || reason.trim() === '') throw draftCancelReasonRequired();
    if (Array.from(reason).length > REASON_MAX) throw draftCancelReasonTooLong();
    requireStatus(journal, 'DRAFT');
    bump(journal, 'CANCELLED', reason);
  }),
];
