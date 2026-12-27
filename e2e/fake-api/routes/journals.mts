import { randomUUID } from 'node:crypto';
import {
  branchVisibility,
  canSee,
  requireAuthority,
  requireBranchPermission,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, problem, readBody, sendJson, stringField, UUID } from '../http.mts';
import { sendIdempotentWith } from '../idempotency.mts';
import {
  businessDateIsoOf,
  entriesOf,
  entryWire,
  isoOfWire,
  journalEntrySeedId,
  lineageWire,
  nextEntryNumber,
  summaryWire,
} from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeJournalEntry, FakeJournalLine } from '../state.mts';
import { fiscalPeriodCovering } from './fiscal-calendar.mts';
import { functionalDebitTotal, requireWithinLimit } from './authority-limits.mts';
import { ensureManualJournalsSeeded } from './manual-journals.mts';

/**
 * Posted journals (`JournalController`, `/api/v1/accounting/journals`, contract E). The entries are the
 * run's ledger (ledger.mts): the seeded manual postings, the savings and loan postings, a reversal, a
 * revaluation, and each manual approval or reversal this run makes.
 *
 * The reads carry no route gate: they are target-aware. Without `branch_id` the search needs
 * `journal.view` tenant-wide; with it, `journal.view` at that branch. A single journal, its lineage
 * and the by-number read go through the reader's branch visibility: a tenant-wide reader gets the true
 * `404`; a branch-scoped reader gets one `403` for a miss, another branch's journal and a branchless
 * one alike (`JournalAccess`, `refuseIfScoped`).
 *
 * The search is keyset, newest first by posting date then id (both descending). `size` (default 25,
 * 1 to 100) rows are read plus one, so `next_cursor` (`<ISO date>.<id>`) is set only when another row
 * exists. The window is required: `from` and `to` are `dd-MM-yyyy`, at most 366 days inclusive.
 *
 * The reversal (`POST .../reversal`) follows Assumption 5 in order: `journal.reverse` at the route and
 * tenant-wide; the reason (`422`); the original (`404`); a reversal of a reversal (`422`); the
 * separation of duties (`403`, the poster or the preparer); a date before the original (`422`); a
 * branch original from a session on that branch (`403`); an existing reversal replays (`200`,
 * `replayed: true`) when the requested date matches, else `409`; then the posting date (after today
 * `422`, before it `journal.post_prior_period`) and its open period (the four `409`s). A new reversal
 * takes the next entry number and mirrors the lines with the sides flipped. It runs through the
 * Idempotency-Key, so a retry with the same key replays the stored response.
 *
 * Not modelled (the fake's limits): the rate limit on the search (`accounting-report`), the
 * `business_date_not_open` check, the account eligibility of a reversal's lines, the context mismatch
 * (`accounting.context_mismatch`), and the sub-ledger statements behind a posting.
 */

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;
const MAX_WINDOW_DAYS = 366;
const REASON_MAX = 500;
/** `Long.MAX_VALUE`: a larger entry number is `invalid_parameter`. */
const MAX_ENTRY_NUMBER = BigInt('9223372036854775807');
const CURSOR =
  /^(\d{4}-\d{2}-\d{2})\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

// --- Problems ---------------------------------------------------------------------------------

const invalidJson = () => problem(400, 'invalid_json', 'Malformed request body.');
const invalidParameter = (detail: string) => problem(400, 'invalid_parameter', detail);
const notFound = () => problem(404, 'accounting.journal_not_found', 'Journal not found.');
const forbiddenRead = () => problem(403, 'forbidden', 'Missing permission: journal.view.');
const reportRangeInvalid = () =>
  problem(422, 'accounting.report_range_invalid', 'The end date is before the start date.');
const reportRangeTooWide = () =>
  problem(422, 'accounting.report_range_too_wide', 'The range is more than 366 days.');
const branchNotInOrganisation = () =>
  problem(422, 'accounting.branch_not_in_organisation', 'The branch is not in this organisation.');
const reversalReasonRequired = () =>
  problem(422, 'accounting.reversal_reason_required', 'A reversal needs a reason.');
const reversalReasonTooLong = () =>
  problem(422, 'accounting.reversal_reason_too_long', 'The reason is longer than 500 characters.');
const notReversible = () =>
  problem(422, 'accounting.reversal_not_reversible', 'This journal cannot be reversed.');
const closingNotReversible = () =>
  problem(
    422,
    'accounting.closing_journal_not_reversible',
    'A year-end closing journal is not reversed.',
  );
const openingNotReversible = () =>
  problem(
    422,
    'accounting.opening_journal_not_reversible',
    'An opening journal is not reversed on its own.',
  );
const appropriationNotReversible = () =>
  problem(
    422,
    'accounting.appropriation_journal_not_reversible',
    'An appropriation journal is reversed only through its appropriation.',
  );
const reversalDateBeforeOriginal = () =>
  problem(
    422,
    'accounting.reversal_date_before_original',
    'The reversal date is before the journal date.',
  );
const alreadyReversed = () =>
  problem(409, 'accounting.journal_already_reversed', 'The journal is already reversed.');
const selfReversal = () =>
  problem(
    403,
    'accounting.journal_self_reversal',
    'You cannot reverse a journal you posted or prepared.',
  );
const branchMismatch = () =>
  problem(
    403,
    'accounting.reversal_branch_mismatch',
    'Reverse this journal from a session on its branch.',
  );
const postingDateInFuture = () =>
  problem(422, 'accounting.posting_date_in_future', 'The posting date is after the business date.');
const businessDateUnavailable = () =>
  problem(409, 'accounting.business_date_unavailable', 'The business date is not available.');
const fiscalPeriodNotFound = () =>
  problem(409, 'accounting.fiscal_period_not_found', 'No fiscal period covers the posting date.');
const fiscalPeriodNotYetOpen = () =>
  problem(409, 'accounting.fiscal_period_not_yet_open', 'The fiscal period is not open yet.');
const fiscalPeriodClosed = () =>
  problem(409, 'accounting.fiscal_period_closed', 'The fiscal period is closed.');
const fiscalPeriodLocked = () =>
  problem(409, 'accounting.fiscal_period_locked', 'The fiscal period is locked.');
const postingRetriesExhausted = () =>
  problem(
    409,
    'accounting.posting_retries_exhausted',
    'The ledger was busy. Retry the request; it is safe to retry.',
  );

/** `PostedJournalResponse`: one journal of a reversal, which this fake never spreads over branches. */
const journalRef = (entry: FakeJournalEntry) => ({
  journal_entry_id: entry.id,
  entry_number: entry.entryNumber,
  branch_id: entry.branchId,
});

/**
 * The browser trigger for `posting_retries_exhausted`: reversing this seeded branchless manual
 * journal (1012) loses the serialization race on every attempt, as `PostingTransactionBoundary`
 * refuses it with a `409`. No other journal does.
 */
const RETRIES_EXHAUSTED_JOURNAL_ID = journalEntrySeedId(12);

// --- Access -----------------------------------------------------------------------------------

function journalAccess(context: RouteContext): AccessContext {
  const access = requireContext(context);
  requireTenantContext(access);
  ensureManualJournalsSeeded(context.state);
  return access;
}

/** The journal id in the path, lower-cased; a malformed id is `invalid_parameter`. */
function idParam(context: RouteContext): string {
  const id = context.params.journal_id ?? '';
  if (!UUID.test(id)) throw invalidParameter('The journal id is not valid.');
  return id.toLowerCase();
}

/**
 * A journal the reader may see (`JournalAccess`). A tenant-wide reader gets the true `404` for a miss;
 * a branch-scoped reader gets `403` for a miss, another branch's journal, and a branchless one alike.
 */
function readableEntry(
  access: AccessContext,
  entry: FakeJournalEntry | undefined,
): FakeJournalEntry {
  const visibility = branchVisibility(access, 'journal.view');
  if (visibility === 'all') {
    if (entry === undefined) throw notFound();
    return entry;
  }
  if (entry === undefined || entry.branchId === null || !canSee(visibility, entry.branchId)) {
    throw forbiddenRead();
  }
  return entry;
}

// --- Parsing ----------------------------------------------------------------------------------

const isIsoDate = (value: string): boolean => {
  const ms = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === value;
};

/** A window bound (`dd-MM-yyyy`) as ISO; anything else is `invalid_parameter` (the controller's check). */
function windowBoundOf(raw: string, name: string): string {
  const iso = isoOfWire(raw);
  if (iso === null) {
    throw invalidParameter(`The ${name} parameter must be a date as dd-MM-yyyy.`);
  }
  return iso;
}

/** The keyset cursor (`<ISO date>.<id>`), or null when absent; a malformed one is `invalid_parameter`. */
function cursorOf(raw: string | null): { date: string; id: string } | null {
  if (raw === null) return null;
  const match = CURSOR.exec(raw);
  const date = match?.[1];
  const id = match?.[2];
  if (date === undefined || id === undefined || !isIsoDate(date)) {
    throw invalidParameter('The cursor is not valid.');
  }
  return { date, id };
}

/** The page size (default 25); anything outside 1 to 100 is `invalid_parameter`. */
function sizeOf(raw: string | null): number {
  if (raw === null) return DEFAULT_PAGE_SIZE;
  const size = /^[0-9]+$/.test(raw) ? Number(raw) : Number.NaN;
  if (!(size >= 1 && size <= MAX_PAGE_SIZE)) {
    throw invalidParameter(`The page size must be between 1 and ${String(MAX_PAGE_SIZE)}.`);
  }
  return size;
}

/** The inclusive day count of an ISO window. */
const daysInclusive = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;

/** The reversal's `posting_date` (`dd-MM-yyyy`) as ISO; absent or `null` is null, anything else invalid. */
function reversalDateOf(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw invalidJson();
  const iso = isoOfWire(value);
  if (iso === null) throw invalidJson();
  return iso;
}

const newestFirst = (a: FakeJournalEntry, b: FakeJournalEntry): number => {
  if (a.postingDate !== b.postingDate) return a.postingDate < b.postingDate ? 1 : -1;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
};

const flipped = (side: string): string => (side === 'DEBIT' ? 'CREDIT' : 'DEBIT');

// --- Reversal ---------------------------------------------------------------------------------

interface Answer {
  status: number;
  body: unknown;
}

/** The reversal of journal `journalId` (Assumption 5, in its order). Replays an existing one. */
function reverse(
  context: RouteContext,
  access: AccessContext,
  journalId: string,
  reason: string,
  requestedIso: string | null,
): Answer {
  const { state } = context;
  const actor = access.claims.userId;
  const original = entriesOf(state).find((entry) => entry.id === journalId);
  if (original === undefined) throw notFound();
  if (original.entryType === 'REVERSAL') throw notReversible();
  if (original.entryType === 'CLOSING') throw closingNotReversible();
  if (original.entryType === 'OPENING') throw openingNotReversible();
  if (original.entryType === 'APPROPRIATION') throw appropriationNotReversible();
  if (original.postedBy === actor || original.preparedBy === actor) throw selfReversal();
  if (requestedIso !== null && requestedIso < original.postingDate) {
    throw reversalDateBeforeOriginal();
  }
  if (original.branchId !== null && original.branchId !== access.claims.branchId) {
    throw branchMismatch();
  }
  // The reverser's limit is judged before the replay branch (JournalReversalService: every control
  // runs under the advisory lock, so a retry is held to what the original was).
  const judgedOn = businessDateIsoOf(state, access.organisation.id);
  if (judgedOn !== null) {
    requireWithinLimit(
      access,
      'JOURNAL_REVERSE',
      functionalDebitTotal(original.lines),
      original.functionalCurrencyCode,
      judgedOn,
    );
  }

  const existing = entriesOf(state).find((entry) => entry.reversesJournalEntryId === original.id);
  if (existing !== undefined) {
    if (requestedIso !== existing.request.requestedPostingDate) throw alreadyReversed();
    return {
      status: 200,
      body: {
        reversal: entryWire(access, existing),
        reversed_journal_entry_id: original.id,
        journals: [journalRef(existing)],
        replayed: true,
      },
    };
  }

  const today = businessDateIsoOf(state, access.organisation.id);
  if (today === null) throw businessDateUnavailable();
  const posting = requestedIso ?? today;
  if (posting > today) throw postingDateInFuture();
  if (posting < today) requirePermission(access, 'journal.post_prior_period');
  const period = fiscalPeriodCovering(state, posting);
  if (period === undefined) throw fiscalPeriodNotFound();
  if (period.status === 'FUTURE') throw fiscalPeriodNotYetOpen();
  if (period.status === 'CLOSED') throw fiscalPeriodClosed();
  if (period.status === 'LOCKED') throw fiscalPeriodLocked();
  if (original.id === RETRIES_EXHAUSTED_JOURNAL_ID) throw postingRetriesExhausted();

  // The platform's rule (JournalReversalService.mirror): a line with a sub-ledger reference keeps the
  // module that owns its position; every other line is filed under accounting.
  const lines: FakeJournalLine[] = original.lines.map((line) => ({
    ...line,
    side: flipped(line.side),
    sourceModule: line.subledgerReference === null ? 'accounting' : line.sourceModule,
  }));
  const reversal: FakeJournalEntry = {
    id: randomUUID(),
    entryNumber: nextEntryNumber(state),
    entryType: 'REVERSAL',
    branchId: original.branchId,
    fiscalPeriodId: period.id,
    postingDate: posting,
    businessDate: today,
    currencyCode: original.currencyCode,
    functionalCurrencyCode: original.functionalCurrencyCode,
    narrative: reason,
    reversesJournalEntryId: original.id,
    postedAt: new Date().toISOString(),
    postedBy: actor,
    preparedBy: null,
    lines,
    request: {
      id: randomUUID(),
      sourceModule: 'accounting',
      sourceEntityType: 'JOURNAL_REVERSAL',
      sourceEntityId: original.id,
      sourceReference: `reversal:${original.id}`,
      eventCode: 'JOURNAL_REVERSAL',
      postingRuleVersionId: null,
      correctsPostingRequestId: null,
      requestedPostingDate: requestedIso,
    },
  };
  entriesOf(state).push(reversal);
  context.res.setHeader('Location', `/api/v1/accounting/journals/${reversal.id}`);
  return {
    status: 201,
    body: {
      reversal: entryWire(access, reversal),
      reversed_journal_entry_id: original.id,
      journals: [journalRef(reversal)],
      replayed: false,
    },
  };
}

const ENTRY_TYPES = [
  'STANDARD',
  'MANUAL',
  'REVERSAL',
  'REVALUATION',
  'CLOSING',
  'OPENING',
  'APPROPRIATION',
];

// --- Routes -----------------------------------------------------------------------------------

export const journalRoutes: readonly Route[] = [
  route('GET', '/api/v1/accounting/journals', (context) => {
    const access = journalAccess(context);
    const { query, state } = context;

    // The controller's checks first: the window is required, and each parameter is well formed.
    const fromRaw = query.get('from');
    const toRaw = query.get('to');
    if (fromRaw === null || toRaw === null) {
      const missing = fromRaw === null ? 'from' : 'to';
      throw problem(400, 'missing_parameter', `The ${missing} parameter is required.`);
    }
    const from = windowBoundOf(fromRaw, 'from');
    const to = windowBoundOf(toRaw, 'to');
    const branchRaw = query.get('branch_id');
    if (branchRaw !== null && !UUID.test(branchRaw)) {
      throw invalidParameter('The branch_id parameter must be a uuid.');
    }
    const periodRaw = query.get('fiscal_period_id');
    if (periodRaw !== null && !UUID.test(periodRaw)) {
      throw invalidParameter('The fiscal_period_id parameter must be a uuid.');
    }
    const entryType = query.get('entry_type');
    if (entryType !== null && !ENTRY_TYPES.includes(entryType)) {
      throw invalidParameter('The entry type is not valid.');
    }
    const cursor = cursorOf(query.get('cursor'));

    // The service: the permission (before any branch lookup), the window, the size, the branch.
    const branchId = branchRaw === null ? null : branchRaw.toLowerCase();
    if (branchId === null) {
      requirePermission(access, 'journal.view');
    } else {
      requireBranchPermission(access, 'journal.view', branchId);
    }
    if (to < from) throw reportRangeInvalid();
    if (daysInclusive(from, to) > MAX_WINDOW_DAYS) throw reportRangeTooWide();
    const size = sizeOf(query.get('size'));
    if (
      branchId !== null &&
      !state.branches.some(
        (branch) => branch.id === branchId && branch.organisationId === access.organisation.id,
      )
    ) {
      throw branchNotInOrganisation();
    }
    const periodId = periodRaw === null ? null : periodRaw.toLowerCase();

    const matching = entriesOf(state)
      .filter((entry) => entry.postingDate >= from && entry.postingDate <= to)
      .filter((entry) => branchId === null || entry.branchId === branchId)
      .filter((entry) => entryType === null || entry.entryType === entryType)
      .filter((entry) => periodId === null || entry.fiscalPeriodId === periodId)
      .sort(newestFirst);
    const after =
      cursor === null
        ? matching
        : matching.filter(
            (entry) =>
              entry.postingDate < cursor.date ||
              (entry.postingDate === cursor.date && entry.id < cursor.id),
          );
    const items = after.slice(0, size);
    const last = items[items.length - 1];
    sendJson(context.res, 200, {
      items: items.map((entry) => summaryWire(access, entry)),
      next_cursor:
        after.length > size && last !== undefined ? `${last.postingDate}.${last.id}` : null,
      page_size: size,
    });
  }),

  route('GET', '/api/v1/accounting/journals/by-number/:entry_number', (context) => {
    const access = journalAccess(context);
    const raw = context.params.entry_number ?? '';
    if (!/^[0-9]+$/.test(raw) || BigInt(raw) > MAX_ENTRY_NUMBER) {
      throw invalidParameter('The entry number is not valid.');
    }
    const number = BigInt(raw).toString();
    const entry = entriesOf(context.state).find((candidate) => candidate.entryNumber === number);
    sendJson(context.res, 200, entryWire(access, readableEntry(access, entry)));
  }),

  route('GET', '/api/v1/accounting/journals/:journal_id', (context) => {
    const access = journalAccess(context);
    const id = idParam(context);
    const entry = entriesOf(context.state).find((candidate) => candidate.id === id);
    sendJson(context.res, 200, entryWire(access, readableEntry(access, entry)));
  }),

  route('GET', '/api/v1/accounting/journals/:journal_id/lineage', (context) => {
    const access = journalAccess(context);
    const id = idParam(context);
    const entry = entriesOf(context.state).find((candidate) => candidate.id === id);
    sendJson(context.res, 200, lineageWire(access, readableEntry(access, entry)));
  }),

  route('POST', '/api/v1/accounting/journals/:journal_id/reversal', async (context) => {
    const access = journalAccess(context);
    requireAuthority(access, ['journal.reverse']);
    requirePermission(access, 'journal.reverse');
    const id = idParam(context);
    const raw = await readBody(context.req);
    const body = raw === undefined ? {} : objectBody(raw, ['reason', 'posting_date']);
    const requestedIso = reversalDateOf(body.posting_date);
    const reason = stringField(body, 'reason', { required: false });
    if (reason === null || reason.trim() === '') throw reversalReasonRequired();
    if (Array.from(reason).length > REASON_MAX) throw reversalReasonTooLong();
    sendIdempotentWith(context, body, () => reverse(context, access, id, reason, requestedIso));
  }),
];
