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
  readRawBody,
  reasonField,
  sendJson,
  stringField,
  UUID,
} from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { isoOfWire, wireOfIso } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeInterestDeclaration, RunState } from '../state.mts';
import { itemsOf } from './appropriations.mts';
import { businessDay, movementsOf, refuse } from './deposit-accounts.mts';
import { calendarOf } from './fiscal-calendar.mts';
import {
  bylawsInForce,
  FILE_STARTS,
  invalidBody,
  invalidParameter,
  isWireDate,
  sendFile,
} from './members.mts';
import { makerCheckerRequired } from './settings.mts';
import { cents, sumOf, wireAmount } from './share-accounts.mts';

/**
 * The yearly interest on member deposits (platform #593, `DepositInterestController`). The platform
 * works it out and posts it in background jobs, so here each is done once the declaration has been
 * read again: a page sees it under way first. The basis is always what the account holds today, which
 * is enough for a screen. A member who chose savings without having an account stays owed.
 */

const BASE = '/api/v1/deposits/bosa-interest-declarations';
const PREPARE = 'bosa_interest.prepare';
const APPROVE = 'bosa_interest.approve';
const VIEW = 'bosa_deposit.view';
const STATUSES = [
  ...['DRAFT', 'PENDING', 'APPROVED', 'POSTED', 'PAYING', 'PAID'],
  ...['REJECTED', 'WITHDRAWN', 'REVERSED'],
];
const ENDED = ['REJECTED', 'WITHDRAWN', 'REVERSED'];
const RATE = /^\d{1,3}(\.\d{1,4})?$/;
const MAX_FILE = 5 * 1024 * 1024;

const notFound = () => problem(404, 'resource_not_found', 'The requested resource was not found.');
const refused = (status: number, code: string) =>
  refuse(status, `interest_${code}`, 'Not possible now.');

function caller(context: RouteContext, code: string): AccessContext {
  const access = requireContext(context);
  requireAuthority(access, [code]);
  requireTenantContext(access);
  requirePermission(access, code);
  return access;
}

const rowsOf = (state: RunState) => (state.interestDeclarations ??= []);

function declarationOf(context: RouteContext): FakeInterestDeclaration {
  const id = context.params.declaration_id ?? '';
  if (!UUID.test(id)) throw invalidParameter('declaration_id');
  const found = rowsOf(context.state).find((declaration) => declaration.id === id);
  if (!found) throw notFound();
  return found;
}

const taxPercent = (state: RunState, declaration: FakeInterestDeclaration): string | null =>
  declaration.taxPercent ?? state.depositPack?.interestTaxPercent ?? null;

/** What each open account of the product earns, in cents. */
function shares(state: RunState, declaration: FakeInterestDeclaration) {
  if (declaration.kind === 'INTERIM' || declaration.status === 'DRAFT') return [];
  const percent = taxPercent(state, declaration);
  return (state.depositAccounts ?? [])
    .filter(({ productId, closedOn }) => productId === declaration.productId && closedOn === null)
    .map((account) => {
      const basis = sumOf(movementsOf(state, account.id));
      const gross = Math.round((basis * Number(declaration.ratePercent)) / 100);
      const tax = percent === null ? null : Math.round((gross * Number(percent)) / 100);
      return { account, basis, gross, tax, paid: declaration.paid[account.id] ?? null };
    })
    .filter(({ gross }) => gross > 0)
    .sort((a, b) => a.account.accountNumber.localeCompare(b.account.accountNumber));
}

const isOwed = ({ status }: FakeInterestDeclaration) => status === 'POSTED' || status === 'PAYING';

function wire(state: RunState, declaration: FakeInterestDeclaration) {
  const { year } = declaration;
  const product = state.depositProducts?.find(({ id }) => id === declaration.productId);
  return {
    id: declaration.id,
    bosa_product_id: declaration.productId,
    product_code: product?.code ?? '',
    kind: declaration.kind,
    status: declaration.status,
    rate_percent: Number(declaration.ratePercent).toFixed(4),
    fiscal_year_id: year?.id ?? null,
    year_start_date: year ? wireOfIso(year.startDate) : null,
    year_end_date: year ? wireOfIso(year.endDate) : null,
    basis: year ? 'WEIGHTED_AVERAGE' : null,
    interest_source: year ? (declaration.appropriationId ? 'SURPLUS' : 'EXPENSE') : null,
    appropriation_id: declaration.appropriationId,
    effective_from: declaration.effectiveFrom ? wireOfIso(declaration.effectiveFrom) : null,
    currency_code: 'KES',
    total_gross:
      !year || declaration.status === 'DRAFT'
        ? null
        : wireAmount(shares(state, declaration).reduce((sum, { gross }) => sum + gross, 0)),
    meeting_minute_attached: declaration.minute !== null,
    withholding_tax_percent: declaration.taxPercent,
    declared_by: declaration.declaredBy,
    declared_at: declaration.declaredAt,
    decided_by: declaration.decidedBy,
    decided_at: declaration.decidedAt,
    decision_reason: declaration.decisionReason,
    self_approved:
      !['REJECTED', 'WITHDRAWN'].includes(declaration.status) &&
      declaration.decidedBy === declaration.declaredBy,
    reversed_by: declaration.reversedBy,
    reversed_on: declaration.reversedOn ? wireOfIso(declaration.reversedOn) : null,
    reversal_reason: declaration.reversalReason,
  };
}

/** Ends a job after the read that saw it under way. */
function advance(declaration: FakeInterestDeclaration): void {
  if (declaration.kind === 'INTERIM') return;
  if (declaration.status === 'DRAFT') declaration.status = 'PENDING';
  else if (declaration.status === 'APPROVED') declaration.status = 'POSTED';
}

function list(context: RouteContext): void {
  caller(context, VIEW);
  const { query, state } = context;
  const product = query.get('bosa_product_id');
  const kind = query.get('kind');
  const status = query.get('status');
  if (product !== null && !UUID.test(product)) throw invalidParameter('bosa_product_id');
  if (kind !== null && kind !== 'YEAR' && kind !== 'INTERIM') throw invalidParameter('kind');
  if (status !== null && !STATUSES.includes(status)) throw invalidParameter('status');
  const rows = rowsOf(state)
    .filter((each) => product === null || each.productId === product)
    .filter((each) => kind === null || each.kind === kind)
    .filter((each) => status === null || each.status === status)
    .sort((a, b) => b.declaredAt.localeCompare(a.declaredAt));
  const page = pageOf(rows, query);
  sendJson(context.res, 200, { ...page, items: page.items.map((each) => wire(state, each)) });
}

function read(context: RouteContext): void {
  caller(context, VIEW);
  const declaration = declarationOf(context);
  sendJson(context.res, 200, wire(context.state, declaration));
  advance(declaration);
}

function totals(context: RouteContext): void {
  caller(context, VIEW);
  const { state } = context;
  const declaration = declarationOf(context);
  const rows = shares(state, declaration);
  const percent = taxPercent(state, declaration);
  const sum = (of: (row: (typeof rows)[number]) => number) =>
    rows.reduce((all, row) => all + of(row), 0);
  const net = ({ gross, tax }: (typeof rows)[number]) => gross - (tax ?? 0);
  // Fixed by the first payment: until then what is owed is before the tax.
  const fixed = declaration.taxPercent !== null;
  sendJson(context.res, 200, {
    ...{ id: declaration.id, status: declaration.status, currency_code: 'KES' },
    accounts: rows.length,
    gross_amount: wireAmount(sum(({ gross }) => gross)),
    withholding_tax_amount: wireAmount(fixed ? sum(({ tax }) => tax ?? 0) : 0),
    paid_amount: wireAmount(sum((row) => (row.paid === null ? 0 : net(row)))),
    owed_amount: wireAmount(
      isOwed(declaration)
        ? sum((row) => (row.paid !== null ? 0 : fixed ? net(row) : row.gross))
        : 0,
    ),
    tax_percent: percent,
    expected_tax_amount: percent === null ? null : wireAmount(sum(({ tax }) => tax ?? 0)),
    expected_net_amount: percent === null ? null : wireAmount(sum(net)),
  });
}

function allocations(context: RouteContext): void {
  caller(context, VIEW);
  const { state, query } = context;
  const declaration = declarationOf(context);
  const owed = query.get('owed');
  if (owed !== null && owed !== 'true' && owed !== 'false') throw invalidParameter('owed');
  const fixed = declaration.taxPercent !== null;
  const rows = shares(state, declaration).filter(
    ({ paid }) => owed !== 'true' || (paid === null && isOwed(declaration)),
  );
  const page = pageOf(rows, query);
  sendJson(context.res, 200, {
    ...page,
    items: page.items.map(({ account, basis, gross, tax, paid }) => ({
      id: `61${account.id.slice(2)}`,
      ...{ bosa_account_id: account.id, account_number: account.accountNumber },
      ...{ member_id: account.memberId, branch_id: account.branchId, currency_code: 'KES' },
      ...{ basis_amount: wireAmount(basis), gross_amount: wireAmount(gross) },
      withholding_tax_amount: fixed ? wireAmount(tax ?? 0) : null,
      net_amount: fixed ? wireAmount(gross - (tax ?? 0)) : null,
      posting_journal_id: null,
      paid_on: paid === null ? null : wireOfIso(paid.on),
      paid_route: paid?.route ?? null,
      payment_journal_id: null,
    })),
  });
}

const answer = ({ id, status }: FakeInterestDeclaration) => ({ id, status });
const now = () => new Date().toISOString();

function rateOf(body: Record<string, unknown>): string {
  const rate = stringField(body, 'rate_percent', { required: true }) ?? '';
  if (!RATE.test(rate) || Number(rate) > 100) throw refused(422, 'rate_invalid');
  return rate;
}

function productOf(state: RunState, body: Record<string, unknown>): string {
  const id = stringField(body, 'bosa_product_id', { required: true }) ?? '';
  const product = state.depositProducts?.find((each) => each.id === id);
  if (product?.productType !== 'MEMBER_DEPOSIT') {
    throw refuse(422, 'product_unknown', 'The product does not exist.');
  }
  const inForce = state.depositProductVersions?.some(
    ({ productId, status }) => productId === id && status === 'APPROVED',
  );
  if (inForce !== true) throw refuse(422, 'product_not_in_force', 'No rules in force.');
  return id;
}

const declared = (
  access: AccessContext,
  over: Pick<FakeInterestDeclaration, 'productId' | 'kind' | 'status' | 'ratePercent'> &
    Partial<FakeInterestDeclaration>,
): FakeInterestDeclaration => ({
  id: randomUUID(),
  ...{ year: null, appropriationId: null, effectiveFrom: null, minute: null, taxPercent: null },
  ...{ decidedBy: null, decidedAt: null, decisionReason: null, paid: {} },
  ...{ reversedBy: null, reversedOn: null, reversalReason: null },
  ...{ declaredBy: access.claims.userId, declaredAt: now() },
  ...over,
});

/** `BosaInterestRules`: the year is over, and its own by-laws say what pays for it. */
function requireSource(
  state: RunState,
  access: AccessContext,
  year: { id: string; endDate: string },
  appropriationId: string | null,
): void {
  const bylaws = bylawsInForce(state, access.organisation.id, year.endDate);
  if (!bylaws) throw problem(409, 'member.bylaw_version_missing', 'No by-laws in force.');
  if (bylaws.parameters.deposit_interest_basis === undefined) {
    throw problem(409, 'member.bylaw_parameter_missing', 'The by-laws do not state it.');
  }
  if (bylaws.parameters.deposit_interest_source === 'SURPLUS') {
    if (appropriationId === null) throw refused(422, 'appropriation_required');
    const source = itemsOf(state).find(({ id }) => id === appropriationId);
    const line = source?.lines.find(({ kind }) => kind === 'DEPOSIT_INTEREST');
    if (source?.status !== 'POSTED' || !line) throw refused(422, 'appropriation_invalid');
    if (source.yearEndDate !== year.endDate) throw refused(422, 'year_invalid');
    return;
  }
  if (appropriationId !== null) throw refused(422, 'appropriation_not_used');
  const closed = calendarOf(state)
    .periods.filter(({ fiscalYearId }) => fiscalYearId === year.id)
    .every(({ status }) => status === 'CLOSED' || status === 'LOCKED');
  if (closed) throw refused(409, 'year_closed');
}

async function declare(context: RouteContext): Promise<void> {
  const access = caller(context, PREPARE);
  const { state } = context;
  const raw = await readBody(context.req);
  const body = objectBody(raw, [
    ...['bosa_product_id', 'fiscal_year_id', 'rate_percent', 'appropriation_id'],
  ]);
  const fiscalYearId = stringField(body, 'fiscal_year_id', { required: true }) ?? '';
  const appropriationId = stringField(body, 'appropriation_id', { required: false });
  sendIdempotent(
    context,
    raw,
    () => {
      const ratePercent = rateOf(body);
      const productId = productOf(state, body);
      const year = calendarOf(state).years.find(({ id }) => id === fiscalYearId);
      if (!year) throw refused(422, 'year_invalid');
      if (year.endDate >= businessDay(state, access)) throw refused(422, 'year_not_ended');
      requireSource(state, access, year, appropriationId);
      const taken = rowsOf(state).some(
        (each) =>
          each.productId === productId && each.year?.id === year.id && !ENDED.includes(each.status),
      );
      if (taken) throw refused(409, 'already_declared');
      const { id, startDate, endDate } = year;
      const declaration = declared(access, {
        ...{ productId, kind: 'YEAR', status: 'DRAFT', ratePercent, appropriationId },
        year: { id, startDate, endDate },
      });
      rowsOf(state).push(declaration);
      return answer(declaration);
    },
    201,
  );
}

async function propose(context: RouteContext): Promise<void> {
  const access = caller(context, PREPARE);
  const { state } = context;
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['bosa_product_id', 'rate_percent', 'effective_from']);
  const from = stringField(body, 'effective_from', { required: true }) ?? '';
  const effectiveFrom = isoOfWire(from);
  if (!isWireDate(from) || effectiveFrom === null) throw invalidBody();
  sendIdempotent(
    context,
    raw,
    () => {
      const ratePercent = rateOf(body);
      const productId = productOf(state, body);
      const today = businessDay(state, access);
      if (effectiveFrom < today) throw refuse(422, 'effective_from_past', 'Over already.');
      const limit = `${String(Number(today.slice(0, 4)) + 1)}${today.slice(4)}`;
      if (effectiveFrom > limit) throw refuse(422, 'effective_from_too_far', 'Too far ahead.');
      const waiting = rowsOf(state).some(
        (each) =>
          each.kind === 'INTERIM' && each.productId === productId && each.status === 'PENDING',
      );
      if (waiting) throw refused(409, 'already_declared');
      const declaration = declared(access, {
        ...{ productId, kind: 'INTERIM', status: 'PENDING', ratePercent, effectiveFrom },
      });
      rowsOf(state).push(declaration);
      return answer(declaration);
    },
    201,
  );
}

type Act = (scene: {
  declaration: FakeInterestDeclaration;
  access: AccessContext;
  state: RunState;
  body: Record<string, unknown>;
}) => void;

function mutation(verb: string, code: string, keys: readonly string[], apply: Act): Route {
  return route('POST', `${BASE}/:declaration_id/${verb}`, async (context) => {
    const access = caller(context, code);
    const raw = await readBody(context.req);
    const body = objectBody(raw ?? {}, keys);
    const declaration = declarationOf(context);
    sendIdempotent(context, raw, () => {
      apply({ declaration, access, state: context.state, body });
      return answer(declaration);
    });
  });
}

const secondPerson = (state: RunState, access: AccessContext) =>
  makerCheckerRequired(state, access.organisation.id, 'require_maker_checker_for_deposit_interest');

function decided(declaration: FakeInterestDeclaration, access: AccessContext, status: string) {
  declaration.status = status as FakeInterestDeclaration['status'];
  declaration.decidedBy = access.claims.userId;
  declaration.decidedAt = now();
}

async function attach(context: RouteContext): Promise<void> {
  caller(context, PREPARE);
  const file = await readRawBody(context.req);
  const declaration = declarationOf(context);
  const contentType = context.req.headers['content-type'] ?? '';
  const stop = (status: number, code: string) => problem(status, code, 'Not accepted.');
  if (file.length > MAX_FILE) throw stop(413, 'request_body_too_large');
  const content = file.toString('base64');
  sendIdempotent(context, [contentType, content], () => {
    if (
      declaration.kind === 'INTERIM' ||
      !['DRAFT', 'PENDING', 'APPROVED', 'POSTED'].includes(declaration.status)
    ) {
      throw refused(409, 'minute_fixed');
    }
    if (file.length === 0) throw stop(422, 'document_store.empty');
    const start = FILE_STARTS[contentType];
    if (!start) throw stop(422, 'document_store.type_not_allowed');
    if (start.some((byte, index) => file[index] !== byte)) {
      throw stop(422, 'document_store.content_mismatch');
    }
    declaration.minute = { contentType, content };
    return answer(declaration);
  });
}

function download(context: RouteContext): void {
  caller(context, VIEW);
  const { minute } = declarationOf(context);
  if (minute === null) throw notFound();
  sendFile(context, minute);
}

/** Pays who can be paid the way they chose, or as the by-laws say. */
function pay(state: RunState, declaration: FakeInterestDeclaration, on: string): void {
  for (const { account, paid } of shares(state, declaration)) {
    const route = account.interestRoute ?? 'DEPOSITS';
    const reached =
      route !== 'SAVINGS' ||
      state.depositAccounts?.some(
        ({ memberId, productId, status }) =>
          memberId === account.memberId && productId !== declaration.productId && status === 'OPEN',
      );
    if (paid === null && reached && route !== 'PAYABLE')
      declaration.paid[account.id] = { route, on };
  }
  declaration.status = shares(state, declaration).every((row) => row.paid !== null)
    ? 'PAID'
    : 'PAYING';
}

export const depositInterestRoutes: readonly Route[] = [
  route('GET', BASE, list),
  route('POST', BASE, declare),
  route('POST', `${BASE}/interim`, propose),
  route('GET', `${BASE}/:declaration_id`, read),
  route('GET', `${BASE}/:declaration_id/totals`, totals),
  route('GET', `${BASE}/:declaration_id/allocations`, allocations),
  route('GET', `${BASE}/:declaration_id/meeting-minute`, download),
  route('POST', `${BASE}/:declaration_id/meeting-minute`, attach),
  mutation('withdraw', PREPARE, [], ({ declaration, access }) => {
    if (!['DRAFT', 'PENDING'].includes(declaration.status)) throw refused(409, 'not_pending');
    if (declaration.declaredBy !== access.claims.userId) throw refused(403, 'not_declarer');
    decided(declaration, access, 'WITHDRAWN');
  }),
  mutation('reject', APPROVE, ['reason'], ({ declaration, access, body }) => {
    const reason = reasonField(body, true);
    if (declaration.status !== 'PENDING') throw refused(409, 'not_pending');
    if (declaration.declaredBy === access.claims.userId) throw refused(403, 'self_decision');
    decided(declaration, access, 'REJECTED');
    declaration.decisionReason = reason;
  }),
  mutation('approve', APPROVE, [], ({ declaration, access, state }) => {
    if (declaration.status !== 'PENDING') throw refused(409, 'not_pending');
    if (declaration.declaredBy === access.claims.userId && secondPerson(state, access)) {
      throw refused(403, 'self_decision');
    }
    const source = itemsOf(state).find(({ id }) => id === declaration.appropriationId);
    const line = source?.lines.find(({ kind }) => kind === 'DEPOSIT_INTEREST');
    const gross = shares(state, declaration).reduce((sum, row) => sum + row.gross, 0);
    if (line && gross > cents(line.amount)) throw refused(422, 'appropriation_exceeded');
    decided(declaration, access, 'APPROVED');
  }),
  mutation('pay', APPROVE, [], ({ declaration, access, state }) => {
    if (!isOwed(declaration)) throw refused(409, 'not_posted');
    if (declaration.minute === null) throw refused(409, 'minute_required');
    declaration.taxPercent = taxPercent(state, declaration);
    if (declaration.taxPercent === null) {
      throw problem(422, 'regulatory.parameter_missing', 'The pack does not state the tax.');
    }
    pay(state, declaration, businessDay(state, access));
  }),
  mutation('reverse', APPROVE, ['reason'], ({ declaration, access, state, body }) => {
    const reason = reasonField(body, true);
    requirePermission(access, 'journal.reverse');
    if (declaration.status !== 'POSTED') {
      throw refused(409, declaration.status === 'PAYING' ? 'not_reversible' : 'not_posted');
    }
    const me = access.claims.userId;
    if (declaration.decidedBy === me) throw refused(403, 'self_decision');
    if (declaration.declaredBy === me && secondPerson(state, access)) {
      throw refused(403, 'self_decision');
    }
    declaration.status = 'REVERSED';
    declaration.reversedBy = me;
    declaration.reversedOn = businessDay(state, access);
    declaration.reversalReason = reason;
  }),
];
