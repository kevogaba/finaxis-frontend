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
  readBody,
  readVersionField,
  stringField,
  UUID,
} from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { sendNamed } from '../named.mts';
import {
  atStorageScale,
  businessDateIsoOf,
  entriesOf,
  isoOfWire,
  nextEntryNumber,
  wireOfIso,
  journalsOfRequest,
} from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import { ACCOUNTING_SCENARIO_IDS } from '../scenarios.mts';
import type { FakeAppropriation, FakeJournalEntry, FakeJournalLine, RunState } from '../state.mts';
import { retainedEarningsOf } from '../year-end.mts';
import { requireWithinLimit } from './authority-limits.mts';
import { fiscalPeriodCovering, fiscalYearSeedId } from './fiscal-calendar.mts';
import { accountName, APPROPRIATION_ACCOUNTS, chartOf } from './gl-accounts.mts';
import { ensureManualJournalsSeeded } from './manual-journals.mts';

/**
 * Surplus appropriations (`SurplusAppropriationController`, ADR 0061 D11), with the refusals in the
 * platform's order. The year's surplus and the balance of retained earnings are fixed numbers here,
 * so nothing in a run can change a surplus after it was submitted.
 */

const BASE = '/api/v1/accounting/surplus-appropriations';
const STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'POSTED', 'CANCELLED', 'REVERSED'];
const TEXT_MAX = 500;
const MAKER = ACCOUNTING_SCENARIO_IDS.members.accountant.user;
const CHECKER = ACCOUNTING_SCENARIO_IDS.members.approver.user;
const MICROS = BigInt(1_000_000);
/** FY2025's surplus, what retained earnings holds, and the least share the statutory reserve gets. */
const NET_SURPLUS = '500000.000000';
const RETAINED = '650000.000000';
const MINIMUM_PERCENT = '20.0000';
const MINIMUM = BigInt(100_000) * MICROS;

/** The first is the run's own; the rest are cancelled ones, to fill a second page. */
export const appropriationSeedId = (n: number): string =>
  `ee000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const micros = (value: string): bigint => BigInt(atStorageScale(value).replace('.', ''));
const textOf = (value: bigint): string =>
  `${String(value / MICROS)}.${String(value % MICROS).padStart(6, '0')}`;
const totalOf = (item: FakeAppropriation): bigint =>
  item.lines.reduce((sum, line) => sum + micros(line.amount), BigInt(0));

// --- Seeds ------------------------------------------------------------------------------------

const seedItem = (n: number, values: Partial<FakeAppropriation>): FakeAppropriation => ({
  id: appropriationSeedId(n),
  yearEndDate: '2025-12-31',
  agmDate: '2026-08-28',
  postingDate: '2026-09-07',
  surplusSource: 'LEDGER',
  netSurplus: NET_SURPLUS,
  minimumPercent: null,
  narrative: 'As resolved at the 2026 AGM',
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
  lines: [
    {
      kind: 'STATUTORY_RESERVE',
      accountId: APPROPRIATION_ACCOUNTS.statutory,
      amount: '100000.000000',
    },
    {
      kind: 'RESERVE_TRANSFER',
      accountId: APPROPRIATION_ACCOUNTS.welfare,
      amount: '50000.000000',
    },
  ],
  ...values,
});

function seedItems(state: RunState): FakeAppropriation[] {
  const submitted = { submittedBy: MAKER, submittedAt: '2026-09-07T07:00:00Z' };
  const decided = { decidedBy: CHECKER, decidedAt: '2026-09-07T07:30:00Z' };
  const cancelled = Array.from({ length: 12 }, (_, index) =>
    seedItem(index + 2, { status: 'CANCELLED', statusReason: 'Prepared before the AGM' }),
  );
  switch (state.appropriationSeed) {
    case 'draft':
      return [seedItem(1, {}), ...cancelled];
    case 'rejected':
      return [
        seedItem(1, {
          ...submitted,
          ...decided,
          statusReason: 'The AGM resolved 60,000 for welfare.',
          rowVersion: 2,
        }),
      ];
    case 'pending':
      return [seedItem(1, { ...submitted, status: 'PENDING_APPROVAL', rowVersion: 1 })];
    case 'posted': {
      const item = seedItem(1, {
        ...submitted,
        ...decided,
        status: 'POSTED',
        minimumPercent: MINIMUM_PERCENT,
        rowVersion: 2,
      });
      post(state, item, CHECKER, '2026-09-07');
      return [item];
    }
    case undefined:
      return [];
  }
}

/** The run's surplus appropriations. */
export function itemsOf(state: RunState): FakeAppropriation[] {
  ensureManualJournalsSeeded(state);
  state.appropriations ??= seedItems(state);
  return state.appropriations;
}

// --- Refusals ---------------------------------------------------------------------------------

const refuse = (status: number, code: string, detail: string) =>
  problem(status, `accounting.${code}`, detail);
const invalidParameter = (detail: string) => problem(400, 'invalid_parameter', detail);

function access(context: RouteContext, code: string): AccessContext {
  const caller = requireContext(context);
  requireTenantContext(caller);
  requireAuthority(caller, [code]);
  requirePermission(caller, code);
  return caller;
}

const stale = () =>
  refuse(409, 'appropriation_stale', 'The appropriation changed since it was read.');

function itemOr404(context: RouteContext): FakeAppropriation {
  const id = context.params.appropriation_id ?? '';
  if (!UUID.test(id)) throw invalidParameter('The appropriation id is not valid.');
  const item = itemsOf(context.state).find((candidate) => candidate.id === id.toLowerCase());
  if (item === undefined) {
    throw refuse(404, 'appropriation_not_found', 'The appropriation does not exist.');
  }
  return item;
}

function requireStatus(item: FakeAppropriation, status: string): void {
  if (item.status !== status) {
    throw refuse(
      409,
      'appropriation_transition_not_allowed',
      'The appropriation cannot take this transition.',
    );
  }
}

/** A required reason that is missing or blank refuses with its own code first. */
function reasonOf(raw: string | null, missing?: string): string | null {
  const trimmed = (raw ?? '').trim();
  if (missing !== undefined && trimmed === '') throw refuse(422, missing, 'A reason is required.');
  if (raw !== null && Array.from(raw).length > TEXT_MAX) {
    throw refuse(422, 'reason_too_long', 'A reason is at most 500 characters.');
  }
  return trimmed === '' ? null : trimmed;
}

/** What submit and approve check besides the content: one per year, the minimum, the balance. */
function requireRules(state: RunState, item: FakeAppropriation): void {
  const posted = itemsOf(state).some(
    (other) => other.status === 'POSTED' && other.yearEndDate === item.yearEndDate,
  );
  if (posted) {
    throw refuse(
      409,
      'appropriation_exists',
      'The year already has a posted surplus appropriation.',
    );
  }
  if (state.noReserveMinimum === true) {
    throw problem(409, 'regulatory.parameter_missing', 'The pack does not hold the parameter.');
  }
  const reserve = item.lines
    .filter((line) => line.kind === 'STATUTORY_RESERVE')
    .reduce((sum, line) => sum + micros(line.amount), BigInt(0));
  if (reserve < MINIMUM) {
    throw refuse(422, 'reserve_transfer_below_minimum', 'The reserve transfer is too small.');
  }
  if (totalOf(item) > micros(RETAINED)) {
    throw refuse(
      409,
      'appropriation_exceeds_retained_earnings',
      'The lines take more than retained earnings holds.',
    );
  }
}

function todayOf(context: RouteContext, caller: AccessContext): string {
  const today = businessDateIsoOf(context.state, caller.organisation.id);
  if (today === null) {
    throw refuse(409, 'business_date_unavailable', 'The business date is not available.');
  }
  return today;
}

/** The engine's judgement of a posting date, as the journals' own reversal makes it. */
function requirePostable(caller: AccessContext, state: RunState, date: string, today: string) {
  if (date > today) {
    throw refuse(422, 'posting_date_in_future', 'The posting date is after the business date.');
  }
  if (date < today) requirePermission(caller, 'journal.post_prior_period');
  const status = fiscalPeriodCovering(state, date)?.status;
  if (status === undefined) {
    throw refuse(422, 'fiscal_period_not_found', 'No fiscal period covers the date.');
  }
  if (status !== 'OPEN') {
    const code = status === 'FUTURE' ? 'not_yet_open' : status.toLowerCase();
    throw refuse(409, `fiscal_period_${code}`, 'The fiscal period does not take postings.');
  }
}

// --- Posting ----------------------------------------------------------------------------------

function post(state: RunState, item: FakeAppropriation, actor: string, today: string) {
  const line = (accountId: string, side: string, amount: string): FakeJournalLine => ({
    accountId,
    side,
    amount,
    currencyCode: 'KES',
    functionalAmount: amount,
    functionalPerUnitRate: '1.0000000000',
    narrative: null,
    subledgerReference: null,
    sourceModule: 'accounting',
  });
  const entry: FakeJournalEntry = {
    id: randomUUID(),
    entryNumber: nextEntryNumber(state),
    entryType: 'APPROPRIATION',
    branchId: null,
    fiscalPeriodId: fiscalPeriodCovering(state, item.postingDate)?.id ?? '',
    postingDate: item.postingDate,
    businessDate: today,
    currencyCode: 'KES',
    functionalCurrencyCode: 'KES',
    narrative: item.narrative ?? `Surplus appropriation for the year ended ${item.yearEndDate}`,
    reversesJournalEntryId: null,
    postedAt: new Date().toISOString(),
    postedBy: actor,
    preparedBy: item.createdBy,
    lines: [
      line(retainedEarningsOf(state)?.id ?? '', 'DEBIT', textOf(totalOf(item))),
      ...item.lines.map((own) => line(own.accountId, 'CREDIT', own.amount)),
    ],
    request: {
      id: randomUUID(),
      sourceModule: 'accounting',
      sourceEntityType: 'SURPLUS_APPROPRIATION',
      sourceEntityId: item.id,
      sourceReference: `surplus-appropriation:${item.id}`,
      eventCode: 'SURPLUS_APPROPRIATION',
      postingRuleVersionId: null,
      correctsPostingRequestId: null,
      requestedPostingDate: item.postingDate,
    },
  };
  entriesOf(state).push(entry);
  item.postingRequestId = entry.request.id;
  return entry;
}

function reversalOf(
  state: RunState,
  original: FakeJournalEntry,
  values: { date: string; today: string; actor: string; reason: string },
): FakeJournalEntry {
  const reversal: FakeJournalEntry = {
    ...original,
    id: randomUUID(),
    entryNumber: nextEntryNumber(state),
    entryType: 'REVERSAL',
    fiscalPeriodId: fiscalPeriodCovering(state, values.date)?.id ?? '',
    postingDate: values.date,
    businessDate: values.today,
    narrative: values.reason,
    reversesJournalEntryId: original.id,
    postedAt: new Date().toISOString(),
    postedBy: values.actor,
    preparedBy: null,
    lines: original.lines.map((line) => ({
      ...line,
      side: line.side === 'DEBIT' ? 'CREDIT' : 'DEBIT',
    })),
    request: {
      ...original.request,
      id: randomUUID(),
      sourceEntityType: 'JOURNAL_REVERSAL',
      sourceEntityId: original.id,
      sourceReference: `reversal:${original.id}`,
      eventCode: 'JOURNAL_REVERSAL',
    },
  };
  entriesOf(state).push(reversal);
  return reversal;
}

// --- Wire shape -------------------------------------------------------------------------------

/** What a draft or a pending one is measured against now; null for the rest. */
const limitsOf = (state: RunState, item: FakeAppropriation) =>
  ['DRAFT', 'PENDING_APPROVAL'].includes(item.status)
    ? {
        minimum_percent: state.noReserveMinimum === true ? null : '20',
        minimum_reserve: state.noReserveMinimum === true ? null : textOf(MINIMUM),
        retained_earnings: RETAINED,
      }
    : null;

/** The list sends no lines, no journal and no limits. */
const itemWire = (
  item: FakeAppropriation,
  extra: { listed?: boolean; journal?: FakeJournalEntry } = {},
) => ({
  id: item.id,
  year_end_date: wireOfIso(item.yearEndDate),
  fiscal_year_id: fiscalYearSeedId(Number(item.yearEndDate.slice(0, 4))),
  agm_date: wireOfIso(item.agmDate),
  posting_date: wireOfIso(item.postingDate),
  surplus_source: item.surplusSource,
  net_surplus: item.netSurplus,
  functional_currency_code: 'KES',
  minimum_percent: item.minimumPercent,
  limits: null,
  pack_version_id: null,
  narrative: item.narrative,
  status: item.status,
  status_reason: item.statusReason,
  created_by: item.createdBy,
  submitted_by: item.submittedBy,
  submitted_at: item.submittedAt,
  decided_by: item.decidedBy,
  decided_at: item.decidedAt,
  posting_request_id: item.postingRequestId,
  reversed_by: item.reversedBy,
  reversed_at: item.reversedAt,
  reversal_posting_request_id: item.reversalPostingRequestId,
  row_version: item.rowVersion,
  lines:
    extra.listed === true
      ? null
      : item.lines.map((line, index) => ({
          line_number: index + 1,
          kind: line.kind,
          gl_account_id: line.accountId,
          account_code: null,
          account_name: null,
          amount: line.amount,
        })),
  journal:
    extra.journal === undefined
      ? null
      : {
          journal_entry_id: extra.journal.id,
          entry_number: extra.journal.entryNumber,
          branch_id: null,
        },
});

// --- Routes -----------------------------------------------------------------------------------

interface ActInput {
  reason: string | null;
  postingDate: string | null;
}
type Act = (
  context: RouteContext,
  caller: AccessContext,
  input: ActInput,
) => { item: FakeAppropriation; journal?: FakeJournalEntry };

/** The status a decision that may name the version it judges starts from; the rest take none. */
const JUDGED_FROM: Partial<Record<string, string>> = {
  submit: 'DRAFT',
  approve: 'PENDING_APPROVAL',
  reject: 'PENDING_APPROVAL',
};

/** A decision: its permission, its optional body, then the act. */
function transition(verb: string, permission: string, act: Act): Route {
  return route('POST', `${BASE}/:appropriation_id/${verb}`, async (context) => {
    const caller = access(context, permission);
    if (verb === 'reverse') requirePermission(caller, 'appropriation.view');
    const raw = await readBody(context.req);
    const judged = JUDGED_FROM[verb];
    const keys = [
      ...(verb === 'submit' ? [] : ['reason']),
      ...(verb === 'reverse' ? ['posting_date'] : []),
      ...(judged === undefined ? [] : ['row_version']),
    ];
    const body = raw === undefined ? {} : objectBody(raw, keys);
    const read = readVersionField(body);
    const reason = stringField(body, 'reason', { required: false });
    const wire = verb === 'reverse' ? stringField(body, 'posting_date', { required: false }) : null;
    const postingDate = wire === null ? null : isoOfWire(wire);
    if (wire !== null && postingDate === null) {
      throw problem(400, 'invalid_json', 'Malformed request body.');
    }
    sendIdempotent(context, body, () => {
      const now = itemOr404(context);
      if (read !== null && now.status === judged && now.rowVersion !== read) throw stale();
      const { item, journal } = act(context, caller, { reason, postingDate });
      item.rowVersion += 1;
      return itemWire(item, { journal });
    });
  });
}

// --- Creating and changing a draft --------------------------------------------------------------

const DRAFT_KEYS = [
  'year_end_date',
  'agm_date',
  'posting_date',
  'surplus_source',
  'declared_net_surplus',
  'statutory_reserve_amount',
  'transfers',
  'dividend',
  'deposit_interest',
  'narrative',
];
const TRANSFERS_MAX = 20;
const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
const SURPLUS = /^-?\d{1,17}(\.\d{1,6})?$/;

const invalidField = (field: string, code: string) =>
  problem(400, 'validation_failed', 'Validation failed.', [
    { field, code, message: 'is not valid' },
  ]);
const malformed = () => problem(400, 'invalid_json', 'Malformed request body.');

type DraftInput = Pick<
  FakeAppropriation,
  'yearEndDate' | 'agmDate' | 'postingDate' | 'surplusSource' | 'narrative'
> & {
  declared: string | null;
  statutory: string | null;
  transfers: { accountId: string; amount: string }[];
  dividend: { accountId: string; amount: string } | null;
  depositInterest: { accountId: string; amount: string } | null;
};

function patternField(body: Record<string, unknown>, key: string, pattern: RegExp): string | null {
  const value = stringField(body, key, { required: false });
  if (value !== null && !pattern.test(value)) throw invalidField(key, 'Pattern');
  return value;
}

function transfersOf(raw: unknown): DraftInput['transfers'] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw malformed();
  if (raw.length > TRANSFERS_MAX) throw invalidField('transfers', 'Size');
  return raw.map((entry: unknown) => transferOf(entry, 'transfers'));
}

function transferOf(raw: unknown, field: string): DraftInput['transfers'][number] {
  const transfer = objectBody(raw, ['gl_account_id', 'amount']);
  const accountId = stringField(transfer, 'gl_account_id', { required: false });
  const amount = patternField(transfer, 'amount', AMOUNT);
  if (accountId === null) throw invalidField(`${field}.gl_account_id`, 'NotNull');
  if (amount === null) throw invalidField(`${field}.amount`, 'NotNull');
  if (!UUID.test(accountId)) throw malformed();
  return { accountId: accountId.toLowerCase(), amount };
}

function draftInput(body: Record<string, unknown>): DraftInput {
  const purpose = (key: string) =>
    body[key] === undefined || body[key] === null ? null : transferOf(body[key], key);
  const date = (key: string): string => {
    const wire = stringField(body, key, { required: false });
    if (wire === null) throw invalidField(key, 'NotNull');
    const iso = isoOfWire(wire);
    if (iso === null) throw malformed();
    return iso;
  };
  const surplusSource = stringField(body, 'surplus_source', { required: false });
  if (surplusSource === null) throw invalidField('surplus_source', 'NotNull');
  if (!['LEDGER', 'DECLARED'].includes(surplusSource)) throw malformed();
  return {
    yearEndDate: date('year_end_date'),
    agmDate: date('agm_date'),
    postingDate: date('posting_date'),
    surplusSource,
    declared: patternField(body, 'declared_net_surplus', SURPLUS),
    statutory: patternField(body, 'statutory_reserve_amount', AMOUNT),
    transfers: transfersOf(body.transfers),
    dividend: purpose('dividend'),
    depositInterest: purpose('deposit_interest'),
    narrative: stringField(body, 'narrative', { required: false }),
  };
}

function requireNarrative(input: DraftInput): void {
  if (input.narrative !== null && Array.from(input.narrative).length > TEXT_MAX) {
    throw refuse(422, 'appropriation_narrative_too_long', 'A reason is at most 500 characters.');
  }
}

/** The lines, the statutory reserve's first, each on an account that may take it. */
function judgeLines(state: RunState, input: DraftInput): FakeAppropriation['lines'] {
  const chart = chartOf(state);
  const purposes = [
    ...(input.dividend === null ? [] : [{ kind: 'DIVIDEND', ...input.dividend }]),
    ...(input.depositInterest === null
      ? []
      : [{ kind: 'DEPOSIT_INTEREST', ...input.depositInterest }]),
  ];
  const accounts = [...input.transfers, ...purposes].map(({ accountId }) => {
    const account = chart.find((candidate) => candidate.id === accountId);
    if (account === undefined) {
      throw refuse(404, 'gl_account_not_found', 'No such account exists for this organisation.');
    }
    return account;
  });
  const statutory = chart.find((account) => account.designation === 'STATUTORY_RESERVE');
  if (input.statutory !== null && statutory === undefined) {
    throw refuse(
      409,
      'statutory_reserve_account_missing',
      'No account is designated as the statutory reserve.',
    );
  }
  const suitable = accounts.every(
    (account) =>
      account.status === 'ACTIVE' &&
      account.usage === 'POSTABLE' &&
      account.accountClass === 'EQUITY' &&
      account.currencyCode === 'KES' &&
      !account.isControlAccount &&
      !['RETAINED_EARNINGS', 'STATUTORY_RESERVE'].includes(account.designation ?? ''),
  );
  const lines = [
    ...(input.statutory === null
      ? []
      : [
          {
            kind: 'STATUTORY_RESERVE',
            accountId: statutory?.id ?? '',
            amount: atStorageScale(input.statutory),
          },
        ]),
    ...input.transfers.map(({ accountId, amount }) => ({
      kind: 'RESERVE_TRANSFER',
      accountId,
      amount: atStorageScale(amount),
    })),
    ...purposes.map(({ kind, accountId, amount }) => ({
      kind,
      accountId,
      amount: atStorageScale(amount),
    })),
  ];
  // KES has two decimal places, so the last four of six are zero.
  const amounts = lines.every(
    ({ amount }) => micros(amount) > BigInt(0) && micros(amount) % BigInt(10_000) === BigInt(0),
  );
  if (lines.length === 0 || !suitable || !amounts) {
    throw refuse(422, 'appropriation_lines_invalid', 'The lines are not valid.');
  }
  return lines;
}

/** `AppropriationValidator.judge`: the declared figure, the dates, the accounts, then the year. */
function judged(state: RunState, input: DraftInput) {
  if ((input.surplusSource === 'DECLARED') !== (input.declared !== null)) {
    throw refuse(422, 'appropriation_surplus_source_invalid', 'The declared figure is not valid.');
  }
  if (input.agmDate <= input.yearEndDate || input.postingDate < input.agmDate) {
    throw refuse(422, 'appropriation_dates_invalid', 'The dates are not in order.');
  }
  const lines = judgeLines(state, input);
  if (input.surplusSource === 'DECLARED') {
    // These runs have no posted opening balances, so no year can be declared.
    throw refuse(
      422,
      'appropriation_declared_surplus_not_allowed',
      'A declared surplus is only for a year before the opening balances.',
    );
  }
  const period = fiscalPeriodCovering(state, input.yearEndDate);
  const closed =
    input.yearEndDate.endsWith('-12-31') &&
    period !== undefined &&
    ['CLOSED', 'LOCKED'].includes(period.status);
  if (!closed) {
    throw refuse(409, 'appropriation_year_not_closed', 'No closed fiscal year ends on this date.');
  }
  return {
    yearEndDate: input.yearEndDate,
    agmDate: input.agmDate,
    postingDate: input.postingDate,
    surplusSource: input.surplusSource,
    netSurplus: input.yearEndDate === '2025-12-31' ? NET_SURPLUS : '0.000000',
    narrative: (input.narrative ?? '').trim() || null,
    lines,
  };
}

const now = (): string => new Date().toISOString();

function makersDraft(context: RouteContext, caller: AccessContext): FakeAppropriation {
  const item = itemOr404(context);
  if (item.createdBy !== caller.claims.userId) {
    throw refuse(403, 'appropriation_not_the_maker', 'Only its maker may change a draft.');
  }
  requireStatus(item, 'DRAFT');
  return item;
}

/** Approve and reject: one waiting, and a caller who neither made nor submitted it. */
function checkersItem(context: RouteContext, caller: AccessContext): FakeAppropriation {
  const item = itemOr404(context);
  requireStatus(item, 'PENDING_APPROVAL');
  const actor = caller.claims.userId;
  if (item.createdBy === actor || item.submittedBy === actor) {
    throw refuse(
      403,
      'appropriation_self_approval',
      'The maker of an appropriation may not approve or reject it.',
    );
  }
  return item;
}

export const appropriationRoutes: readonly Route[] = [
  route('GET', BASE, (context) => {
    access(context, 'appropriation.view');
    const status = context.query.get('status');
    if (status !== null && !STATUSES.includes(status)) {
      throw invalidParameter('The status is not valid.');
    }
    const page = pageOf(
      itemsOf(context.state).filter((item) => status === null || item.status === status),
      context.query,
    );
    sendNamed(context, {
      ...page,
      items: page.items.map((item) => itemWire(item, { listed: true })),
    });
  }),
  route('GET', `${BASE}/:appropriation_id`, (context) => {
    access(context, 'appropriation.view');
    const item = itemOr404(context);
    const [journal] = journalsOfRequest(context.state, item.postingRequestId);
    const wire = itemWire(item, { journal });
    sendNamed(context, {
      ...wire,
      limits: limitsOf(context.state, item),
      lines: wire.lines?.map((line) => ({
        ...line,
        ...accountName(context.state, line.gl_account_id),
      })),
    });
  }),
  route('POST', BASE, async (context) => {
    const caller = access(context, 'appropriation.prepare');
    const body = objectBody(await readBody(context.req), DRAFT_KEYS);
    const input = draftInput(body);
    sendIdempotent(
      context,
      body,
      () => {
        requireNarrative(input);
        const items = itemsOf(context.state);
        const item = seedItem(0, {
          ...judged(context.state, input),
          id: randomUUID(),
          createdBy: caller.claims.userId,
        });
        items.unshift(item);
        return itemWire(item);
      },
      201,
    );
  }),
  route('PUT', `${BASE}/:appropriation_id`, async (context) => {
    const caller = access(context, 'appropriation.prepare');
    const body = objectBody(await readBody(context.req), ['row_version', ...DRAFT_KEYS]);
    const version = body.row_version;
    if (version === undefined || version === null) throw invalidField('row_version', 'NotNull');
    if (typeof version !== 'number' || !Number.isInteger(version)) throw malformed();
    if (version < 0) throw invalidField('row_version', 'PositiveOrZero');
    const input = draftInput(body);
    sendIdempotent(context, body, () => {
      requireNarrative(input);
      const item = makersDraft(context, caller);
      if (item.rowVersion !== version) {
        throw stale();
      }
      Object.assign(item, judged(context.state, input));
      item.rowVersion += 1;
      return itemWire(item);
    });
  }),
  transition('submit', 'appropriation.prepare', (context, caller) => {
    const item = makersDraft(context, caller);
    requireRules(context.state, item);
    // The last decider stays, as the platform keeps it.
    Object.assign(item, {
      status: 'PENDING_APPROVAL',
      statusReason: null,
      submittedBy: caller.claims.userId,
      submittedAt: now(),
    });
    return { item };
  }),
  transition('cancel', 'appropriation.prepare', (context, caller, input) => {
    const reason = reasonOf(input.reason);
    const item = makersDraft(context, caller);
    Object.assign(item, { status: 'CANCELLED', statusReason: reason });
    return { item };
  }),
  transition('cancel-stranded', 'accounting_draft.cancel', (context, _caller, input) => {
    if ((input.reason ?? '').trim() === '') {
      throw refuse(422, 'draft_cancel_reason_required', 'A reason is required.');
    }
    const reason = reasonOf(input.reason);
    const item = itemOr404(context);
    requireStatus(item, 'DRAFT');
    Object.assign(item, { status: 'CANCELLED', statusReason: reason });
    return { item };
  }),
  transition('approve', 'appropriation.approve', (context, caller, input) => {
    const { state } = context;
    const reason = reasonOf(input.reason);
    const item = checkersItem(context, caller);
    requireRules(state, item);
    const today = todayOf(context, caller);
    requireWithinLimit(caller, 'JOURNAL_APPROVE', textOf(totalOf(item)), 'KES', today);
    requirePostable(caller, state, item.postingDate, today);
    const journal = post(state, item, caller.claims.userId, today);
    Object.assign(item, {
      status: 'POSTED',
      statusReason: reason,
      minimumPercent: MINIMUM_PERCENT,
      decidedBy: caller.claims.userId,
      decidedAt: now(),
    });
    return { item, journal };
  }),
  transition('reject', 'appropriation.approve', (context, caller, input) => {
    const reason = reasonOf(input.reason, 'appropriation_reject_reason_required');
    const item = checkersItem(context, caller);
    Object.assign(item, {
      status: 'DRAFT',
      statusReason: reason,
      decidedBy: caller.claims.userId,
      decidedAt: now(),
    });
    return { item };
  }),
  transition('reverse', 'journal.reverse', (context, caller, input) => {
    const { state } = context;
    const reason = reasonOf(input.reason, 'appropriation_reversal_reason_required') ?? '';
    const item = itemOr404(context);
    requireStatus(item, 'POSTED');
    const actor = caller.claims.userId;
    if ([item.createdBy, item.submittedBy, item.decidedBy].includes(actor)) {
      throw refuse(
        403,
        'appropriation_self_reversal',
        'The maker or approver of an appropriation may not reverse it.',
      );
    }
    const original = entriesOf(state).find((entry) => entry.request.id === item.postingRequestId);
    if (original === undefined) throw new Error('a posted appropriation has its journal');
    if (input.postingDate !== null && input.postingDate < original.postingDate) {
      throw refuse(
        422,
        'reversal_date_before_original',
        'A reversal cannot be dated before the journal it reverses.',
      );
    }
    const today = todayOf(context, caller);
    requireWithinLimit(caller, 'JOURNAL_REVERSE', textOf(totalOf(item)), 'KES', today);
    const date = input.postingDate ?? today;
    requirePostable(caller, state, date, today);
    const journal = reversalOf(state, original, { date, today, actor, reason });
    Object.assign(item, {
      status: 'REVERSED',
      statusReason: reason,
      reversedBy: actor,
      reversedAt: now(),
      reversalPostingRequestId: journal.request.id,
    });
    return { item, journal };
  }),
];
