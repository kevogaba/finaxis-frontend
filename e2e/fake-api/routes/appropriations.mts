import { randomUUID } from 'node:crypto';
import {
  requireAuthority,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField, UUID } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import {
  atStorageScale,
  businessDateIsoOf,
  entriesOf,
  isoOfWire,
  nextEntryNumber,
  wireOfIso,
} from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import { ACCOUNTING_SCENARIO_IDS } from '../scenarios.mts';
import type { FakeAppropriation, FakeJournalEntry, FakeJournalLine, RunState } from '../state.mts';
import { retainedEarningsOf } from '../year-end.mts';
import { requireWithinLimit } from './authority-limits.mts';
import { fiscalPeriodCovering, fiscalYearSeedId } from './fiscal-calendar.mts';
import { APPROPRIATION_ACCOUNTS } from './gl-accounts.mts';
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

function itemsOf(state: RunState): FakeAppropriation[] {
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

/** The list sends no lines; only approve and reverse name the journal. */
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

/** A decision: its permission, its optional body (never `row_version`), then the act. */
function transition(verb: string, permission: string, act: Act): Route {
  return route('POST', `${BASE}/:appropriation_id/${verb}`, async (context) => {
    const caller = access(context, permission);
    if (verb === 'reverse') requirePermission(caller, 'appropriation.view');
    const raw = await readBody(context.req);
    const keys = verb === 'reverse' ? ['reason', 'posting_date'] : ['reason'];
    // Submit has no body at all, so whatever is sent with it is ignored.
    const body = raw === undefined || verb === 'submit' ? {} : objectBody(raw, keys);
    const reason = stringField(body, 'reason', { required: false });
    const wire = verb === 'reverse' ? stringField(body, 'posting_date', { required: false }) : null;
    const postingDate = wire === null ? null : isoOfWire(wire);
    if (wire !== null && postingDate === null) {
      throw problem(400, 'invalid_json', 'Malformed request body.');
    }
    sendIdempotent(context, body, () => {
      const { item, journal } = act(context, caller, { reason, postingDate });
      item.rowVersion += 1;
      return itemWire(item, { journal });
    });
  });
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
    sendJson(context.res, 200, {
      ...page,
      items: page.items.map((item) => itemWire(item, { listed: true })),
    });
  }),
  route('GET', `${BASE}/:appropriation_id`, (context) => {
    access(context, 'appropriation.view');
    sendJson(context.res, 200, itemWire(itemOr404(context)));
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
