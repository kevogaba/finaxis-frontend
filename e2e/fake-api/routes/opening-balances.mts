import { randomUUID } from 'node:crypto';
import {
  requireAuthority,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import {
  objectBody,
  pageOf,
  problem,
  ProblemError,
  readBody,
  readVersionField,
  sendJson,
  stringField,
  UUID,
} from '../http.mts';
import type { Violation } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { sendNamed } from '../named.mts';
import {
  atStorageScale,
  businessDateIsoOf,
  entriesOf,
  isoOfWire,
  nextEntryNumber,
  wireOfIso,
  journalRef,
  journalsOfRequest,
} from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import { ACCOUNTING_SCENARIO_IDS, IDS } from '../scenarios.mts';
import type {
  FakeGlAccount,
  FakeJournalEntry,
  FakeJournalLine,
  FakeOpeningBatch,
  FakeOpeningLine,
  RunState,
} from '../state.mts';
import { openingDepositTotals } from '../deposit-openings.mts';
import { openingLoanTotals } from '../loan-openings.mts';
import { openingShareTotals } from '../share-openings.mts';
import { fiscalPeriodCovering } from './fiscal-calendar.mts';
import {
  accountName,
  chartOf,
  glAccountIdForCode,
  OPENING_DEPOSIT_CONTROLS,
  OPENING_LOAN_CONTROLS,
  OPENING_EXTRA_ACCOUNTS,
  OPENING_INTER_BRANCH_ID,
  OPENING_SHARE_CAPITAL_ID,
  openingExtraAccountId,
} from './gl-accounts.mts';
import {
  compareDec,
  decOf,
  ensureManualJournalsSeeded,
  minorOf,
  multiplyDec,
  roundHalfEven,
  strippedScale,
  sumOf,
} from './manual-journals.mts';
import type { Dec } from './manual-journals.mts';

/**
 * Opening balances (`OpeningBalanceController`; completion contract, section 4), with the refusals
 * in the platform's order. Not modelled, because nothing in the run can cause them: the currency
 * changing under a batch, the FX rounding line, a journal total over 17 digits, a request body over the platform's limit, and the engine's own races. A posted seed's journals exist only once an
 * opening-balance route has been called (the batches are seeded then).
 */

const BASE = '/api/v1/accounting/opening-balances';
const STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'POSTED', 'CANCELLED', 'REVERSED'];
const OPEN_STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'POSTED'];
const TEXT_MAX = 500;
const MAX_LINES = 2000;
const LISTED_ROWS = 20;
const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
const RATE = /^\d{1,10}(\.\d{1,10})?$/;
const CURRENCY = /^[A-Z]{3}$/;
const LINE_KEYS = [
  'branch_id',
  'account_id',
  'currency',
  'side',
  'amount',
  'exchange_rate',
  'subledger_item_count',
];
const MAX_CSV = 524_288;
const CSV_HEADER =
  'account_code,branch_code,currency,direction,amount,exchange_rate,subledger_item_count';
const CSV_NUMBER = /^[0-9]{1,17}(\.[0-9]{1,10})?$/;
const CSV_COUNT = /^[0-9]{1,9}$/;
const ONE = '1.0000000000';
const ZERO: Dec = { units: BigInt(0), scale: 0 };

// --- Seeds ------------------------------------------------------------------------------------

const MAKER = ACCOUNTING_SCENARIO_IDS.members.accountant.user;
const CHECKER = ACCOUNTING_SCENARIO_IDS.members.approver.user;
const SEED_DATE = '2026-08-31';
/** The first is the run's open batch; the rest are cancelled ones, to fill a second page. */
export const openingBatchSeedId = (n: number): string =>
  `ed000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const seedLine = (
  accountId: string,
  side: string,
  amount: string,
  branchId: string | null = null,
  foreign?: { currency: string; rate: string; functional: string },
): FakeOpeningLine => ({
  branchId,
  accountId,
  currency: foreign?.currency ?? 'KES',
  side,
  amount: atStorageScale(amount),
  exchangeRate: foreign === undefined ? ONE : rateAtScale(foreign.rate),
  functionalAmount: atStorageScale(foreign?.functional ?? amount),
  subledgerItemCount: null,
});

const seedBatch = (n: number, values: Partial<FakeOpeningBatch>): FakeOpeningBatch => ({
  id: openingBatchSeedId(n),
  openingDate: SEED_DATE,
  description: null,
  status: 'DRAFT',
  statusReason: null,
  createdBy: MAKER,
  submittedBy: null,
  submittedAt: null,
  decidedBy: null,
  decidedAt: null,
  postingRequestId: null,
  reversedBy: null,
  reversedAt: null,
  reversalPostingRequestId: null,
  rowVersion: 0,
  lines: [],
  ...values,
});

/** Head office and Westlands: 500,000.00 KES a side in all, with one USD line at 129.5. */
const branchLines = (): FakeOpeningLine[] => [
  seedLine(glAccountIdForCode('1000-1.2'), 'DEBIT', '300000.00'),
  seedLine(glAccountIdForCode('1000-3.2'), 'DEBIT', '1000.00', null, {
    currency: 'USD',
    rate: '129.5',
    functional: '129500.00',
  }),
  seedLine(glAccountIdForCode('3000-1.1'), 'CREDIT', '400000.00'),
  seedLine(glAccountIdForCode('1000-1.2'), 'DEBIT', '70500.00', IDS.westlands),
  seedLine(glAccountIdForCode('3000-1.1'), 'CREDIT', '100000.00', IDS.westlands),
];

/** Share capital at Head Office (30,000.00) and Westlands (15,000.00), and the cash behind it. */
const shareLines = (): FakeOpeningLine[] =>
  (
    [
      [IDS.headOffice, '30000.00'],
      [IDS.westlands, '15000.00'],
    ] as const
  ).flatMap(([branchId, amount]) => [
    seedLine(glAccountIdForCode('1000-1.2'), 'DEBIT', amount, branchId),
    seedLine(OPENING_SHARE_CAPITAL_ID, 'CREDIT', amount, branchId),
  ]);

/** Members' deposits, savings and the interest owed on them, by branch, and the cash behind them. */
const depositLines = (): FakeOpeningLine[] => {
  const { MEMBER_DEPOSITS, SAVINGS_DEPOSITS, ACCRUED_INTEREST_PAYABLE } = OPENING_DEPOSIT_CONTROLS;
  return (
    [
      [MEMBER_DEPOSITS, IDS.headOffice, '52000.00'],
      [MEMBER_DEPOSITS, IDS.westlands, '25000.00'],
      [SAVINGS_DEPOSITS, IDS.headOffice, '112500.00'],
      [SAVINGS_DEPOSITS, IDS.westlands, '3000.00'],
      [ACCRUED_INTEREST_PAYABLE, IDS.headOffice, '1250.00'],
    ] as const
  )
    .map(([account, branchId, amount]) => seedLine(account, 'CREDIT', amount, branchId))
    .concat(
      seedLine(glAccountIdForCode('1000-1.2'), 'DEBIT', '165750.00', IDS.headOffice),
      seedLine(glAccountIdForCode('1000-1.2'), 'DEBIT', '28000.00', IDS.westlands),
    );
};

/** What members owe on their loans by branch, the interest on them, and the equity behind them. */
const loanLines = (): FakeOpeningLine[] => {
  const { LOAN_PRINCIPAL, ACCRUED_INTEREST_RECEIVABLE } = OPENING_LOAN_CONTROLS;
  const equity = glAccountIdForCode('3000-1.1');
  return [
    seedLine(LOAN_PRINCIPAL, 'DEBIT', '180000.00', IDS.headOffice),
    seedLine(LOAN_PRINCIPAL, 'DEBIT', '40000.00', IDS.westlands),
    seedLine(ACCRUED_INTEREST_RECEIVABLE, 'DEBIT', '3600.00', IDS.headOffice),
    seedLine(equity, 'CREDIT', '183600.00', IDS.headOffice),
    seedLine(equity, 'CREDIT', '40000.00', IDS.westlands),
  ];
};

function seedBatches(state: RunState): FakeOpeningBatch[] {
  const submitted = { submittedBy: MAKER, submittedAt: '2026-09-07T07:00:00Z' };
  const decided = { decidedBy: CHECKER, decidedAt: '2026-09-07T07:30:00Z' };
  switch (state.openingSeed) {
    case 'draft': {
      const accounts = Array.from({ length: OPENING_EXTRA_ACCOUNTS }, (_, index) =>
        seedLine(openingExtraAccountId(index + 1), 'DEBIT', '1000.00'),
      );
      return [
        seedBatch(1, {
          ...submitted,
          ...decided,
          description: 'Balances from the old system',
          statusReason: 'The equity figure needs a source. Please check it.',
          rowVersion: 4,
          lines: [...accounts, seedLine(glAccountIdForCode('3000-1.1'), 'CREDIT', '130000.00')],
        }),
        ...Array.from({ length: 12 }, (_, index) =>
          seedBatch(index + 2, {
            status: 'CANCELLED',
            description: `Trial load ${String(12 - index)}`,
            statusReason: 'Loaded from the wrong file',
          }),
        ),
      ];
    }
    case 'pending':
      return [
        seedBatch(1, {
          ...submitted,
          status: 'PENDING_APPROVAL',
          description: 'Balances from the old system',
          rowVersion: 2,
          lines: branchLines(),
        }),
      ];
    case 'posted': {
      const batch = seedBatch(1, {
        ...submitted,
        ...decided,
        status: 'POSTED',
        description: 'Balances from the old system',
        rowVersion: 3,
        lines: branchLines(),
      });
      postBatch(state, batch, CHECKER, '2026-09-07');
      return [batch];
    }
    case 'shares':
      return [seedBatch(1, { description: 'Balances from the old system', lines: shareLines() })];
    case 'deposits':
      return [seedBatch(1, { description: 'Balances from the old system', lines: depositLines() })];
    case 'loans':
      return [seedBatch(1, { description: 'Balances from the old system', lines: loanLines() })];
    case 'sharesPending':
      return [
        seedBatch(1, {
          ...submitted,
          status: 'PENDING_APPROVAL',
          description: 'Balances from the old system',
          rowVersion: 1,
          lines: shareLines(),
        }),
      ];
    case 'empty':
    case undefined:
      return [];
  }
}

/** The run's opening balance batches. */
export function batchesOf(state: RunState): FakeOpeningBatch[] {
  ensureManualJournalsSeeded(state);
  state.openingBatches ??= seedBatches(state);
  return state.openingBatches;
}

// --- Decimals ---------------------------------------------------------------------------------

const rateAtScale = (value: string): string => {
  const [whole = '', fraction = ''] = value.split('.');
  return `${whole}.${fraction.padEnd(10, '0')}`;
};

/** A non-negative decimal as text at storage scale (6). */
const textOf = (value: Dec): string => {
  const digits = value.units.toString().padStart(value.scale + 1, '0');
  const whole = digits.slice(0, digits.length - value.scale);
  return atStorageScale(`${whole}.${digits.slice(digits.length - value.scale)}`);
};

const sideTotal = (lines: readonly { side: string; functionalAmount: string }[], side: string) =>
  sumOf(lines.filter((line) => line.side === side).map((line) => decOf(line.functionalAmount)));

const wholeDigits = (value: string): number =>
  (value.split('.')[0] ?? '').replace(/^0+/, '').length;

// --- Refusals ---------------------------------------------------------------------------------

const refuse = (status: number, code: string, detail: string) =>
  problem(status, `accounting.${code}`, detail);
const invalidJson = () => problem(400, 'invalid_json', 'Malformed request body.');
const invalidParameter = (detail: string) => problem(400, 'invalid_parameter', detail);
const transitionNotAllowed = () =>
  refuse(409, 'opening_batch_transition_not_allowed', 'The batch cannot take this transition.');
const afterFirstJournal = () =>
  refuse(409, 'opening_after_first_journal', 'The ledger already holds another journal.');
const businessDateUnavailable = () =>
  refuse(409, 'business_date_unavailable', 'The business date is not available.');

interface RowProblem {
  row: number;
  code: string;
}

/** `OpeningProblemDetail.of`: the only place the row problems are, twenty at most. */
function rowProblems(code: string, problems: readonly RowProblem[]) {
  const listed = problems
    .slice(0, LISTED_ROWS)
    .map((entry) => `Row ${String(entry.row)}: ${entry.code}.`)
    .join(' ');
  const rest = problems.length - LISTED_ROWS;
  return refuse(422, code, rest > 0 ? `${listed} and ${String(rest)} more.` : listed);
}

// --- Reading the request ----------------------------------------------------------------------

function access(context: RouteContext, code: string): AccessContext {
  const caller = requireContext(context);
  requireTenantContext(caller);
  requireAuthority(caller, [code]);
  requirePermission(caller, code);
  return caller;
}

function idParam(context: RouteContext): string {
  const id = context.params.batch_id ?? '';
  if (!UUID.test(id)) throw invalidParameter('The batch id is not valid.');
  return id.toLowerCase();
}

export function batchOr404(state: RunState, id: string): FakeOpeningBatch {
  const batch = batchesOf(state).find((candidate) => candidate.id === id);
  if (batch === undefined) {
    throw refuse(404, 'opening_batch_not_found', 'The opening batch does not exist.');
  }
  return batch;
}

/** Paging outside its range is 422 here; a value that isn't a whole number stays 400. */
function requirePaging(query: URLSearchParams): void {
  for (const [name, least, most] of [
    ['page', 0, Number.MAX_SAFE_INTEGER],
    ['size', 1, 100],
  ] as const) {
    const raw = query.get(name);
    if (raw === null) continue;
    if (!/^-?\d+$/.test(raw)) throw invalidParameter(`The ${name} must be a whole number.`);
    if (Number(raw) < least || Number(raw) > most) {
      throw refuse(422, 'history_page_invalid', 'The page is out of range.');
    }
  }
}

function dateField(body: Record<string, unknown>): string | null {
  const value = stringField(body, 'opening_date', { required: false });
  if (value === null) return null;
  const iso = isoOfWire(value);
  if (iso === null) throw invalidJson();
  return iso;
}

function rowVersionField(body: Record<string, unknown>): number {
  const value = body.row_version;
  if (value === undefined || value === null) {
    throw problem(400, 'validation_failed', 'Validation failed.', [
      { field: 'row_version', code: 'NotNull', message: 'must not be null' },
    ]);
  }
  if (typeof value !== 'number' || !Number.isInteger(value)) throw invalidJson();
  return value;
}

function requireDescription(description: string | null): void {
  if (description !== null && Array.from(description).length > TEXT_MAX) {
    throw refuse(422, 'opening_description_too_long', 'A reason is at most 500 characters.');
  }
}

/** Text as stored: trimmed, and null when nothing is left. */
function blankToNull(text: string | null): string | null {
  const trimmed = (text ?? '').trim();
  return trimmed === '' ? null : trimmed;
}

/** A reason as stored; a required one that is missing or blank refuses with its own code first. */
function reasonOf(raw: string | null, tooLong: string, missing?: string): string | null {
  if (missing !== undefined && (raw === null || raw.trim() === '')) {
    throw refuse(422, missing, 'A reason is required.');
  }
  if (raw !== null && Array.from(raw).length > TEXT_MAX) {
    throw refuse(422, tooLong, 'A reason is at most 500 characters.');
  }
  return blankToNull(raw);
}

function requireBeforeBusinessDate(state: RunState, caller: AccessContext, iso: string): void {
  const today = businessDateIsoOf(state, caller.organisation.id);
  if (today === null) throw businessDateUnavailable();
  if (iso >= today) {
    throw refuse(
      422,
      'opening_date_not_before_business_date',
      'The opening date must be before the business date.',
    );
  }
}

/** Any journal that is neither an opening nor the reversal of one. */
function requireNoOtherJournal(state: RunState): void {
  const entries = entriesOf(state);
  const openings = new Set(
    entries.filter((entry) => entry.entryType === 'OPENING').map((entry) => entry.id),
  );
  const other = entries.some(
    (entry) => !openings.has(entry.id) && !openings.has(entry.reversesJournalEntryId ?? ''),
  );
  if (other) throw afterFirstJournal();
}

const stale = () =>
  refuse(409, 'opening_batch_stale', 'The opening batch changed since it was read.');

/** The maker's acts: found, theirs, still a draft, and (where one is sent) the version they read. */
export function makersDraft(
  context: RouteContext,
  caller: AccessContext,
  rowVersion?: number,
): FakeOpeningBatch {
  const batch = batchOr404(context.state, idParam(context));
  if (batch.createdBy !== caller.claims.userId) {
    throw refuse(403, 'opening_batch_not_the_maker', 'Only the maker may change this batch.');
  }
  if (batch.status !== 'DRAFT') {
    throw refuse(409, 'opening_batch_not_editable', 'The batch is not a draft.');
  }
  if (rowVersion !== undefined && rowVersion !== batch.rowVersion) {
    throw stale();
  }
  return batch;
}

// --- Lines ------------------------------------------------------------------------------------

interface LineInput {
  /** The number a refusal names: the line's position, or its row in an imported file. */
  row: number;
  branchId: string | null;
  account: FakeGlAccount | undefined;
  currency: string;
  side: string;
  amount: string;
  exchangeRate: string | null;
  subledgerItemCount: number | null;
}

/** The request's own rules (`OpeningBalanceApiDtos`): JSON types first, then bean validation. */
function lineInputs(state: RunState, value: unknown): LineInput[] {
  if (value === undefined || value === null) {
    throw problem(400, 'validation_failed', 'Validation failed.', [
      { field: 'lines', code: 'NotNull', message: 'must not be null' },
    ]);
  }
  if (!Array.isArray(value)) throw invalidJson();
  const violations: Violation[] = [];
  if (value.length < 1 || value.length > MAX_LINES) {
    violations.push({ field: 'lines', code: 'Size', message: 'size must be between 1 and 2000' });
  }
  const chart = new Map(chartOf(state).map((account) => [account.id, account]));
  const inputs = value.map((entry: unknown, index): LineInput => {
    const line = objectBody(entry, LINE_KEYS);
    const text = (key: string, required: boolean, pattern?: RegExp): string => {
      const found = stringField(line, key, { required: false });
      const field = `lines[${String(index)}].${key}`;
      if (found === null) {
        if (required) violations.push({ field, code: 'NotNull', message: 'must not be null' });
        return '';
      }
      if (pattern !== undefined && !pattern.test(found)) {
        violations.push({ field, code: 'Pattern', message: `must match "${pattern.source}"` });
      }
      return found;
    };
    const accountId = text('account_id', true);
    const branchId = text('branch_id', false);
    if ((accountId !== '' && !UUID.test(accountId)) || (branchId !== '' && !UUID.test(branchId))) {
      throw invalidJson();
    }
    const side = text('side', true);
    if (side !== '' && side !== 'DEBIT' && side !== 'CREDIT') throw invalidJson();
    const count = line.subledger_item_count ?? null;
    if (count !== null && (typeof count !== 'number' || !Number.isInteger(count))) {
      throw invalidJson();
    }
    if (count !== null && count < 1) {
      violations.push({
        field: `lines[${String(index)}].subledger_item_count`,
        code: 'Min',
        message: 'must be greater than or equal to 1',
      });
    }
    return {
      row: index + 1,
      branchId: branchId === '' ? null : branchId.toLowerCase(),
      account: chart.get(accountId.toLowerCase()),
      currency: text('currency', true, CURRENCY),
      side,
      amount: text('amount', true, AMOUNT),
      exchangeRate:
        (line.exchange_rate ?? null) === null ? null : text('exchange_rate', false, RATE),
      subledgerItemCount: count,
    };
  });
  if (violations.length > 0) {
    throw problem(400, 'validation_failed', 'Validation failed.', violations);
  }
  return inputs;
}

/** `OpeningLinePolicy`: every line judged, each with its first failure; one refuses the whole set. */
function judgeLines(
  state: RunState,
  organisationId: string,
  functionalCurrency: string,
  inputs: readonly LineInput[],
): { lines: FakeOpeningLine[]; problems: RowProblem[] } {
  const branches = new Set(
    state.branches
      .filter((branch) => branch.organisationId === organisationId)
      .map((branch) => branch.id),
  );
  const seen = new Set<string>();
  const lines: FakeOpeningLine[] = [];
  const problems: RowProblem[] = [];
  for (const input of inputs) {
    const judged = judgeLine(input, branches, functionalCurrency);
    if (typeof judged === 'string') {
      problems.push({ row: input.row, code: judged });
      continue;
    }
    const place = `${judged.accountId}|${judged.branchId ?? ''}`;
    if (seen.has(place)) problems.push({ row: input.row, code: 'duplicate_account' });
    else {
      seen.add(place);
      lines.push(judged);
    }
  }
  return { lines, problems };
}

function judgeLine(
  input: LineInput,
  branches: ReadonlySet<string>,
  functionalCurrency: string,
): FakeOpeningLine | string {
  const account = input.account;
  if (account === undefined || account.status === 'CANCELLED') return 'account_unknown';
  if (account.status !== 'ACTIVE' || account.usage !== 'POSTABLE') return 'account_not_postable';
  if (account.designation === 'INTER_BRANCH') return 'account_restricted';
  if (input.branchId !== null && !branches.has(input.branchId)) return 'branch_unknown';
  if (input.currency !== account.currencyCode) return 'currency_mismatch';
  const amount = decOf(input.amount);
  if (
    compareDec(amount, ZERO) === 0 ||
    strippedScale(input.amount) > minorOf(input.currency) ||
    wholeDigits(input.amount) > 17
  ) {
    return 'amount_invalid';
  }
  const foreign = input.currency !== functionalCurrency;
  const rate = input.exchangeRate ?? (foreign ? null : '1');
  if (rate === null || compareDec(decOf(rate), ZERO) === 0 || wholeDigits(rate) > 10) {
    return 'rate_invalid';
  }
  if (!foreign && compareDec(decOf(rate), decOf('1')) !== 0) return 'rate_invalid';
  const functional = roundHalfEven(multiplyDec(amount, decOf(rate)), minorOf(functionalCurrency));
  const functionalAmount = textOf(functional);
  if (wholeDigits(functionalAmount) > 17) return 'amount_invalid';
  if (compareDec(functional, ZERO) === 0) return 'rounds_to_zero';
  return {
    branchId: input.branchId,
    accountId: account.id,
    currency: input.currency,
    side: input.side,
    amount: atStorageScale(input.amount),
    exchangeRate: rateAtScale(rate),
    functionalAmount,
    subledgerItemCount: input.subledgerItemCount,
  };
}

/** `OpeningCsvParser`: the header is row 1, and each row reports its first problem. */
function csvInputs(
  state: RunState,
  organisationId: string,
  csv: string,
): { inputs: LineInput[]; problems: RowProblem[] } {
  const [header, ...rows] = csv
    .replace(/^\uFEFF/, '')
    .replaceAll('\r', '')
    .replace(/\n$/, '')
    .split('\n');
  if (header !== CSV_HEADER) {
    return { inputs: [], problems: [{ row: 1, code: 'header_invalid' }] };
  }
  const accounts = new Map(chartOf(state).map((account) => [account.code, account]));
  const branches = new Map(
    state.branches
      .filter((branch) => branch.organisationId === organisationId)
      .map((branch) => [branch.code, branch.id]),
  );
  const inputs: LineInput[] = [];
  const problems: RowProblem[] = [];
  rows.forEach((text, index) => {
    const row = index + 2;
    const cells = text.split(',').map((cell) => cell.trim());
    const [code = '', branch = '', currency = '', side = '', amount = '', rate = '', count = ''] =
      cells;
    const wrong = text.includes('"')
      ? 'quote_not_supported'
      : cells.length !== 7
        ? 'column_count'
        : side !== 'DEBIT' && side !== 'CREDIT'
          ? 'direction_invalid'
          : !CSV_NUMBER.test(amount) ||
              (rate !== '' && !CSV_NUMBER.test(rate)) ||
              (count !== '' && !(CSV_COUNT.test(count) && Number(count) > 0))
            ? 'number_invalid'
            : null;
    if (wrong !== null) {
      problems.push({ row, code: wrong });
      return;
    }
    inputs.push({
      row,
      // An unknown code is judged after the account, so it is kept as an id no branch has.
      branchId: branch === '' ? null : (branches.get(branch) ?? 'unknown'),
      account: accounts.get(code),
      currency,
      side,
      amount,
      exchangeRate: rate === '' ? null : rate,
      subledgerItemCount: count === '' ? null : Number(count),
    });
  });
  return { inputs, problems };
}

// --- Submit and approve (contract section 4) --------------------------------------------------

type Check = () => void;

/** The platform's checks in its order: the batch's own, each line's, then what is judged on good lines. */
function contentChecks(state: RunState, caller: AccessContext, batch: FakeOpeningBatch) {
  const chart = new Map(chartOf(state).map((account) => [account.id, account]));
  const { problems: ofLines } = judgeLines(
    state,
    caller.organisation.id,
    caller.organisation.baseCurrencyCode,
    batch.lines.map((line, index) => ({
      ...line,
      row: index + 1,
      account: chart.get(line.accountId),
    })),
  );
  const named = new Set(batch.lines.map((line) => line.branchId));
  const ofBatch: Check[] = [
    () => {
      requireBeforeBusinessDate(state, caller, batch.openingDate);
    },
    () => {
      requireOpenPeriod(state, batch.openingDate);
    },
    () => {
      requireNoOtherJournal(state);
    },
    () => {
      if (batch.lines.length < 2) {
        throw refuse(422, 'opening_batch_empty', 'An opening batch needs at least two lines.');
      }
    },
  ];
  const ofTotals: Check[] = [
    () => {
      const inactive = state.branches.some(
        (branch) => named.has(branch.id) && branch.status !== 'ACTIVE',
      );
      if (inactive) throw refuse(409, 'branch_not_postable', 'A branch cannot take postings.');
    },
    () => {
      if (compareDec(sideTotal(batch.lines, 'DEBIT'), sideTotal(batch.lines, 'CREDIT')) !== 0) {
        throw refuse(422, 'opening_batch_unbalanced', 'The batch does not balance.');
      }
    },
    () => {
      if (named.size > 1 && interBranchAccount(state) === undefined) {
        throw refuse(409, 'inter_branch_account_missing', 'There is no inter-branch account.');
      }
    },
    () => {
      requireSubledgerDetail(state, batch, chart);
    },
  ];
  return { ofBatch, ofLines, ofTotals };
}

function requirePostableContent(
  state: RunState,
  caller: AccessContext,
  batch: FakeOpeningBatch,
): void {
  const { ofBatch, ofLines, ofTotals } = contentChecks(state, caller, batch);
  for (const check of ofBatch) check();
  if (ofLines.length > 0) throw rowProblems('opening_lines_invalid', ofLines);
  for (const check of ofTotals) check();
}

/** `OpeningBatchValidator.problems`: every refusal at once; the totals only of enough good lines. */
function contentProblems(state: RunState, caller: AccessContext, batch: FakeOpeningBatch) {
  const { ofBatch, ofLines, ofTotals } = contentChecks(state, caller, batch);
  const refusals = (checks: readonly Check[]) =>
    checks.flatMap((check) => {
      try {
        check();
        return [];
      } catch (error) {
        if (!(error instanceof ProblemError)) throw error;
        const { code, detail } = error.problem;
        return [{ code, detail, line_number: null }];
      }
    });
  return [
    ...refusals(ofBatch),
    ...ofLines.map(({ row, code }) => ({
      code,
      detail: `Line ${String(row)} is not valid.`,
      line_number: row,
    })),
    ...(batch.lines.length >= 2 && ofLines.length === 0 ? refusals(ofTotals) : []),
  ];
}

/** What the members' accounts of a batch add up to on one control account, by branch. */
function detailOf(
  state: RunState,
  batchId: string,
  kind: string,
): { branch_id: string; amount: string }[] | null {
  const deposits = (family: 'bosa' | 'savings') =>
    openingDepositTotals(state, state.depositOpeningLines ?? [], batchId, family);
  const loans = () => openingLoanTotals(state.loanOpeningLines ?? [], batchId);
  switch (kind) {
    case 'SHARE_CAPITAL':
      return openingShareTotals(state.shareOpeningLines ?? [], batchId);
    case 'MEMBER_DEPOSITS':
      return deposits('bosa');
    case 'SAVINGS_DEPOSITS':
      return deposits('savings');
    case 'ACCRUED_INTEREST_PAYABLE':
      return deposits('savings')
        .filter((total) => Number(total.accrued_interest) > 0)
        .map((total) => ({ ...total, amount: total.accrued_interest }));
    case 'LOAN_PRINCIPAL':
      return loans().map((total) => ({ ...total, amount: total.principal }));
    case 'ACCRUED_INTEREST_RECEIVABLE':
      return loans()
        .filter((total) => Number(total.accrued_interest) > 0)
        .map((total) => ({ ...total, amount: total.accrued_interest }));
    default:
      return null;
  }
}

/** The control accounts a module answers for, in the platform's order. */
const DETAILED = [
  'SHARE_CAPITAL',
  'MEMBER_DEPOSITS',
  'SAVINGS_DEPOSITS',
  'ACCRUED_INTEREST_PAYABLE',
  'LOAN_PRINCIPAL',
  'ACCRUED_INTEREST_RECEIVABLE',
];

/** A control account needs a module that answers for its detail. */
function requireSubledgerDetail(
  state: RunState,
  batch: FakeOpeningBatch,
  chart: ReadonlyMap<string, FakeGlAccount>,
): void {
  const control = batch.lines
    .map((line) => chart.get(line.accountId))
    .find(
      (account) =>
        account?.isControlAccount === true &&
        !DETAILED.includes(account.controlSubledgerKind ?? ''),
    );
  if (control !== undefined) {
    throw refuse(
      422,
      'opening_subledger_detail_unavailable',
      `No module answers for the ${control.controlSubledgerKind ?? ''} subsidiary ledger yet, so an opening batch cannot open that control account.`,
    );
  }
  for (const kind of DETAILED) requireDetailAgrees(state, batch, chart, kind);
}

/** What members owe is a debit; what they have with the society is a credit. */
const detailSide = (kind: string) =>
  kind === 'LOAN_PRINCIPAL' || kind === 'ACCRUED_INTEREST_RECEIVABLE' ? 'DEBIT' : 'CREDIT';

/** Every branch's line on the control account, on its own side, equals its members' accounts. */
function requireDetailAgrees(
  state: RunState,
  batch: FakeOpeningBatch,
  chart: ReadonlyMap<string, FakeGlAccount>,
  kind: string,
): void {
  const lines = batch.lines.filter(
    (line) => chart.get(line.accountId)?.controlSubledgerKind === kind,
  );
  const members = new Map<string | null, string>(
    (detailOf(state, batch.id, kind) ?? []).map((total) => [total.branch_id, total.amount]),
  );
  const agrees =
    members.size === lines.length &&
    lines.every(
      (line) =>
        line.side === detailSide(kind) &&
        atStorageScale(members.get(line.branchId) ?? '0') === atStorageScale(line.functionalAmount),
    );
  if (!agrees) {
    throw refuse(
      422,
      'opening_subledger_detail_mismatch',
      `The ${kind} detail does not equal the control account lines.`,
    );
  }
}

function requireOpenPeriod(state: RunState, iso: string): void {
  const period = fiscalPeriodCovering(state, iso);
  if (period === undefined) {
    throw refuse(409, 'fiscal_period_not_found', 'No fiscal period covers the date.');
  }
  if (period.status === 'FUTURE') {
    throw refuse(409, 'fiscal_period_not_yet_open', 'The fiscal period is not open yet.');
  }
  if (period.status !== 'OPEN') {
    throw refuse(409, 'fiscal_period_closed', 'The fiscal period is closed.');
  }
}

const interBranchAccount = (state: RunState): FakeGlAccount | undefined =>
  chartOf(state).find(
    (account) => account.designation === 'INTER_BRANCH' && account.status === 'ACTIVE',
  );

// --- Posting ----------------------------------------------------------------------------------

const flipped = (side: string): string => (side === 'DEBIT' ? 'CREDIT' : 'DEBIT');

/** The inter-branch line that balances one branch of several, or none when it already balances. */
function interBranchLine(lines: readonly FakeOpeningLine[]): FakeJournalLine[] {
  const debit = sideTotal(lines, 'DEBIT');
  const credit = sideTotal(lines, 'CREDIT');
  const order = compareDec(debit, credit);
  if (order === 0) return [];
  const [more, less] = order > 0 ? [debit, credit] : [credit, debit];
  const amount = textOf(sumOf([more, { units: -less.units, scale: less.scale }]));
  return [
    {
      accountId: OPENING_INTER_BRANCH_ID,
      side: order > 0 ? 'CREDIT' : 'DEBIT',
      amount,
      currencyCode: 'KES',
      functionalAmount: amount,
      functionalPerUnitRate: ONE,
      narrative: null,
      subledgerReference: null,
      sourceModule: 'accounting',
    },
  ];
}

/** One `OPENING` journal per branch, head office first, all under one posting request. */
function postBatch(state: RunState, batch: FakeOpeningBatch, actor: string, today: string) {
  const branches = [...new Set(batch.lines.map((line) => line.branchId))].sort((a, b) =>
    (a ?? '') < (b ?? '') ? -1 : 1,
  );
  const requestId = randomUUID();
  const entries = branches.map((branchId): FakeJournalEntry => {
    const own = batch.lines.filter((line) => line.branchId === branchId);
    const currencies = new Set(own.map((line) => line.currency));
    return {
      id: randomUUID(),
      entryNumber: nextEntryNumber(state),
      entryType: 'OPENING',
      branchId,
      fiscalPeriodId: fiscalPeriodCovering(state, batch.openingDate)?.id ?? '',
      postingDate: batch.openingDate,
      businessDate: today,
      currencyCode: currencies.size === 1 ? ([...currencies][0] ?? 'KES') : 'KES',
      functionalCurrencyCode: 'KES',
      narrative: `Opening balances as of ${batch.openingDate}`,
      reversesJournalEntryId: null,
      postedAt: new Date().toISOString(),
      postedBy: actor,
      preparedBy: batch.createdBy,
      lines: [
        ...own.map((line): FakeJournalLine => ({
          accountId: line.accountId,
          side: line.side,
          amount: line.amount,
          currencyCode: line.currency,
          functionalAmount: line.functionalAmount,
          functionalPerUnitRate: line.exchangeRate,
          narrative: null,
          subledgerReference: null,
          sourceModule: 'accounting',
        })),
        ...(branches.length > 1 ? interBranchLine(own) : []),
      ],
      request: {
        id: requestId,
        sourceModule: 'accounting',
        sourceEntityType: 'OPENING_BALANCE_BATCH',
        sourceEntityId: batch.id,
        sourceReference: `opening-balance:${batch.id}`,
        eventCode: 'OPENING_BALANCE',
        postingRuleVersionId: null,
        correctsPostingRequestId: null,
        requestedPostingDate: null,
      },
    };
  });
  entriesOf(state).push(...entries);
  batch.postingRequestId = requestId;
  return entries;
}

function reverseBatch(
  state: RunState,
  batch: FakeOpeningBatch,
  actor: string,
  today: string,
  reason: string,
) {
  const requestId = randomUUID();
  const originals = entriesOf(state).filter(
    (entry) => entry.entryType === 'OPENING' && entry.request.id === batch.postingRequestId,
  );
  const reversals = originals.map((original): FakeJournalEntry => ({
    ...original,
    id: randomUUID(),
    entryNumber: nextEntryNumber(state),
    entryType: 'REVERSAL',
    businessDate: today,
    narrative: reason,
    reversesJournalEntryId: original.id,
    postedAt: new Date().toISOString(),
    postedBy: actor,
    preparedBy: null,
    lines: original.lines.map((line) => ({ ...line, side: flipped(line.side) })),
    request: {
      ...original.request,
      id: requestId,
      sourceEntityType: 'JOURNAL_REVERSAL',
      sourceEntityId: originals[0]?.id ?? original.id,
      sourceReference: `reversal:${originals[0]?.id ?? original.id}`,
      eventCode: 'JOURNAL_REVERSAL',
    },
  }));
  entriesOf(state).push(...reversals);
  batch.reversalPostingRequestId = requestId;
  return reversals;
}

// --- Wire shapes ------------------------------------------------------------------------------

/** Totals and the count come only from `GET /{id}`; `journals` only from approve and reverse. */
function batchWire(
  caller: AccessContext,
  batch: FakeOpeningBatch,
  extra: { totals?: boolean; journals?: readonly FakeJournalEntry[] } = {},
) {
  const total = (side: string) =>
    batch.lines.some((line) => line.side === side) ? textOf(sideTotal(batch.lines, side)) : '0';
  return {
    id: batch.id,
    opening_date: wireOfIso(batch.openingDate),
    description: batch.description,
    functional_currency_code: caller.organisation.baseCurrencyCode,
    status: batch.status,
    status_reason: batch.statusReason,
    created_by: batch.createdBy,
    submitted_by: batch.submittedBy,
    submitted_at: batch.submittedAt,
    decided_by: batch.decidedBy,
    decided_at: batch.decidedAt,
    posting_request_id: batch.postingRequestId,
    reversed_by: batch.reversedBy,
    reversed_at: batch.reversedAt,
    reversal_posting_request_id: batch.reversalPostingRequestId,
    row_version: batch.rowVersion,
    total_debit: extra.totals === true ? total('DEBIT') : null,
    total_credit: extra.totals === true ? total('CREDIT') : null,
    line_count: extra.totals === true ? batch.lines.length : null,
    journals: extra.journals?.map(journalRef) ?? null,
  };
}

const lineWire = (line: FakeOpeningLine, index: number) => ({
  line_number: index + 1,
  branch_id: line.branchId,
  account_id: line.accountId,
  currency: line.currency,
  side: line.side,
  amount: line.amount,
  exchange_rate: line.exchangeRate,
  functional_amount: line.functionalAmount,
  subledger_item_count: line.subledgerItemCount,
});

// --- Routes -----------------------------------------------------------------------------------

type Act = (
  context: RouteContext,
  caller: AccessContext,
  reason: string | null,
) => { batch: FakeOpeningBatch; journals?: readonly FakeJournalEntry[] };

/** The status a decision that may name the version it judges starts from; the rest take none. */
const JUDGED_FROM: Partial<Record<string, string>> = {
  submit: 'DRAFT',
  withdraw: 'PENDING_APPROVAL',
  approve: 'PENDING_APPROVAL',
  reject: 'PENDING_APPROVAL',
};

/** A decision: its permission, its optional body, then the act. */
function transition(verb: string, permission: string, act: Act): Route {
  return route('POST', `${BASE}/:batch_id/${verb}`, async (context) => {
    const caller = access(context, permission);
    const raw = await readBody(context.req);
    const judged = JUDGED_FROM[verb];
    const keys = [
      ...(verb === 'submit' || verb === 'withdraw' ? [] : ['reason']),
      ...(judged === undefined ? [] : ['row_version']),
    ];
    const body = raw === undefined ? {} : objectBody(raw, keys);
    const read = readVersionField(body);
    const reason = stringField(body, 'reason', { required: false });
    sendIdempotent(context, body, () => {
      const now = batchOr404(context.state, idParam(context));
      if (read !== null && now.status === judged && now.rowVersion !== read) throw stale();
      const { batch, journals } = act(context, caller, reason);
      batch.rowVersion += 1;
      return batchWire(caller, batch, { journals });
    });
  });
}

const now = (): string => new Date().toISOString();
const DETAIL_KEYS = ['opening_date', 'description'];

/** Approve and reject: the batch waiting, and a caller who neither made nor submitted it. */
function checkersBatch(context: RouteContext, caller: AccessContext): FakeOpeningBatch {
  const batch = batchOr404(context.state, idParam(context));
  if (batch.status !== 'PENDING_APPROVAL') throw transitionNotAllowed();
  const actor = caller.claims.userId;
  if (batch.createdBy === actor || batch.submittedBy === actor) {
    throw refuse(403, 'opening_batch_self_approval', 'The maker may not decide this batch.');
  }
  return batch;
}

const todayOf = (context: RouteContext, caller: AccessContext): string => {
  const today = businessDateIsoOf(context.state, caller.organisation.id);
  if (today === null) throw businessDateUnavailable();
  return today;
};

export const openingBalanceRoutes: readonly Route[] = [
  route('GET', BASE, (context) => {
    const caller = access(context, 'opening_balance.view');
    const status = context.query.get('status');
    if (status !== null && !STATUSES.includes(status)) {
      throw invalidParameter('The status is not valid.');
    }
    requirePaging(context.query);
    const page = pageOf(
      batchesOf(context.state).filter((batch) => status === null || batch.status === status),
      context.query,
    );
    sendNamed(context, {
      ...page,
      items: page.items.map((batch) => batchWire(caller, batch)),
    });
  }),
  route('GET', `${BASE}/:batch_id`, (context) => {
    const caller = access(context, 'opening_balance.view');
    const batch = batchOr404(context.state, idParam(context));
    const journals = journalsOfRequest(context.state, batch.postingRequestId);
    sendNamed(context, batchWire(caller, batch, { totals: true, journals }));
  }),
  route('GET', `${BASE}/:batch_id/readiness`, (context) => {
    const caller = access(context, 'opening_balance.view');
    const batch = batchOr404(context.state, idParam(context));
    if (batch.status !== 'DRAFT' && batch.status !== 'PENDING_APPROVAL') {
      throw transitionNotAllowed();
    }
    const problems = contentProblems(context.state, caller, batch);
    sendJson(context.res, 200, { ready: problems.length === 0, problems });
  }),
  route('GET', `${BASE}/:batch_id/lines`, (context) => {
    access(context, 'opening_balance.view');
    const id = idParam(context);
    requirePaging(context.query);
    const batch = batchOr404(context.state, id);
    if (context.state.openingMovesOnLinesRead) {
      context.state.openingMovesOnLinesRead = false;
      batch.rowVersion += 1;
    }
    sendNamed(
      context,
      pageOf(
        batch.lines.map((line, index) => ({
          ...lineWire(line, index),
          ...accountName(context.state, line.accountId),
        })),
        context.query,
      ),
    );
  }),
  route('POST', BASE, async (context) => {
    const caller = access(context, 'opening_balance.prepare');
    const raw = await readBody(context.req);
    const body = raw === undefined ? {} : objectBody(raw, DETAIL_KEYS);
    const requested = dateField(body);
    const description = stringField(body, 'description', { required: false });
    sendIdempotent(
      context,
      body,
      () => {
        const { state } = context;
        const batches = batchesOf(state);
        requireDescription(description);
        const today = todayOf(context, caller);
        const dayBefore = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000);
        const openingDate = requested ?? dayBefore.toISOString().slice(0, 10);
        requireBeforeBusinessDate(state, caller, openingDate);
        requireNoOtherJournal(state);
        if (batches.some((batch) => OPEN_STATUSES.includes(batch.status))) {
          throw refuse(409, 'opening_batch_exists', 'The tenant already has an open batch.');
        }
        const batch = seedBatch(0, {
          id: randomUUID(),
          openingDate,
          description: blankToNull(description),
          createdBy: caller.claims.userId,
        });
        // Newest first, as the list reads.
        batches.unshift(batch);
        context.res.setHeader('Location', `${BASE}/${batch.id}`);
        return batchWire(caller, batch);
      },
      201,
    );
  }),
  route('PATCH', `${BASE}/:batch_id`, async (context) => {
    const caller = access(context, 'opening_balance.prepare');
    const body = objectBody(await readBody(context.req), ['row_version', ...DETAIL_KEYS]);
    const rowVersion = rowVersionField(body);
    const requested = dateField(body);
    const description = stringField(body, 'description', { required: false });
    sendIdempotent(context, body, () => {
      requireDescription(description);
      const batch = makersDraft(context, caller, rowVersion);
      const openingDate = requested ?? batch.openingDate;
      requireBeforeBusinessDate(context.state, caller, openingDate);
      batch.openingDate = openingDate;
      if (description !== null) batch.description = blankToNull(description);
      batch.rowVersion += 1;
      return batchWire(caller, batch);
    });
  }),
  route('PUT', `${BASE}/:batch_id/lines`, async (context) => {
    const caller = access(context, 'opening_balance.prepare');
    const body = objectBody(await readBody(context.req), ['row_version', 'lines']);
    const rowVersion = rowVersionField(body);
    const inputs = lineInputs(context.state, body.lines);
    sendIdempotent(context, body, () => {
      const batch = makersDraft(context, caller, rowVersion);
      const { lines, problems } = judgeLines(
        context.state,
        caller.organisation.id,
        caller.organisation.baseCurrencyCode,
        inputs,
      );
      if (problems.length > 0) throw rowProblems('opening_lines_invalid', problems);
      batch.lines = lines;
      batch.rowVersion += 1;
      return batchWire(caller, batch);
    });
  }),
  route('POST', `${BASE}/:batch_id/import`, async (context) => {
    const caller = access(context, 'opening_balance.prepare');
    const body = objectBody(await readBody(context.req), ['row_version', 'csv']);
    const rowVersion = rowVersionField(body);
    const csv = stringField(body, 'csv', { required: false });
    if (csv === null || csv.length < 1 || csv.length > MAX_CSV) {
      throw problem(400, 'validation_failed', 'Validation failed.', [
        csv === null
          ? { field: 'csv', code: 'NotNull', message: 'must not be null' }
          : { field: 'csv', code: 'Size', message: 'size must be between 1 and 524288' },
      ]);
    }
    sendIdempotent(context, body, () => {
      const batch = makersDraft(context, caller, rowVersion);
      const parsed = csvInputs(context.state, caller.organisation.id, csv);
      if (parsed.problems.length > 0) throw rowProblems('opening_import_invalid', parsed.problems);
      if (parsed.inputs.length === 0) {
        throw refuse(422, 'opening_batch_empty', 'The file has no lines.');
      }
      if (parsed.inputs.length > MAX_LINES) {
        throw refuse(422, 'opening_batch_too_large', 'The file has more than 2000 lines.');
      }
      const { lines, problems } = judgeLines(
        context.state,
        caller.organisation.id,
        caller.organisation.baseCurrencyCode,
        parsed.inputs,
      );
      if (problems.length > 0) throw rowProblems('opening_import_invalid', problems);
      batch.lines = lines;
      batch.rowVersion += 1;
      return batchWire(caller, batch);
    });
  }),
  transition('submit', 'opening_balance.prepare', (context, caller) => {
    const batch = makersDraft(context, caller);
    requirePostableContent(context.state, caller, batch);
    Object.assign(batch, {
      status: 'PENDING_APPROVAL',
      statusReason: null,
      submittedBy: caller.claims.userId,
      submittedAt: now(),
      decidedBy: null,
      decidedAt: null,
    });
    return { batch };
  }),
  transition('withdraw', 'opening_balance.prepare', (context, caller) => {
    const batch = batchOr404(context.state, idParam(context));
    if (batch.createdBy !== caller.claims.userId) {
      throw refuse(403, 'opening_batch_not_the_maker', 'Only the maker may change this batch.');
    }
    if (batch.status !== 'PENDING_APPROVAL') throw transitionNotAllowed();
    Object.assign(batch, { status: 'DRAFT', submittedBy: null, submittedAt: null });
    return { batch };
  }),
  transition('approve', 'opening_balance.approve', (context, caller, raw) => {
    const reason = reasonOf(raw, 'reason_too_long');
    const batch = checkersBatch(context, caller);
    requirePostableContent(context.state, caller, batch);
    const actor = caller.claims.userId;
    const journals = postBatch(context.state, batch, actor, todayOf(context, caller));
    Object.assign(batch, {
      status: 'POSTED',
      statusReason: reason,
      decidedBy: actor,
      decidedAt: now(),
    });
    return { batch, journals };
  }),
  transition('reject', 'opening_balance.approve', (context, caller, raw) => {
    const reason = reasonOf(raw, 'reason_too_long', 'opening_reject_reason_required');
    const batch = checkersBatch(context, caller);
    Object.assign(batch, {
      status: 'DRAFT',
      statusReason: reason,
      decidedBy: caller.claims.userId,
      decidedAt: now(),
    });
    return { batch };
  }),
  transition('cancel', 'opening_balance.prepare', (context, caller, raw) => {
    const reason = reasonOf(raw, 'reason_too_long');
    const batch = makersDraft(context, caller);
    Object.assign(batch, { status: 'CANCELLED', statusReason: reason });
    return { batch };
  }),
  transition('cancel-stranded', 'accounting_draft.cancel', (context, _caller, raw) => {
    const reason = reasonOf(raw, 'draft_cancel_reason_too_long', 'draft_cancel_reason_required');
    const batch = batchOr404(context.state, idParam(context));
    if (batch.status !== 'DRAFT') throw transitionNotAllowed();
    Object.assign(batch, { status: 'CANCELLED', statusReason: reason });
    return { batch };
  }),
  transition('reverse', 'opening_balance.reverse', (context, caller, raw) => {
    const reason = reasonOf(raw, 'reason_too_long', 'opening_reversal_reason_required') ?? '';
    const batch = batchOr404(context.state, idParam(context));
    if (batch.status !== 'POSTED') throw transitionNotAllowed();
    const actor = caller.claims.userId;
    if (batch.decidedBy === actor) {
      throw refuse(403, 'opening_batch_self_reversal', 'The approver may not reverse this batch.');
    }
    requireNoOtherJournal(context.state);
    requireOpenPeriod(context.state, batch.openingDate);
    const today = todayOf(context, caller);
    const journals = reverseBatch(context.state, batch, actor, today, reason);
    Object.assign(batch, { status: 'REVERSED', reversedBy: actor, reversedAt: now() });
    return { batch, journals };
  }),
];
