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
import { wireOfIso } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeDividend, FakeShareAccount, RunState } from '../state.mts';
import { itemsOf } from './appropriations.mts';
import { FILE_STARTS, invalidParameter, sendFile } from './members.mts';
import { makerCheckerRequired } from './settings.mts';
import { cents, movementsOf, sumOf, wireAccount, wireAmount } from './share-accounts.mts';
import { refuse } from './share-payments.mts';

/**
 * Dividends on members' shares (platform #559, #562 and #564, `DividendDeclarationController`): one
 * for each posted appropriation with a `DIVIDEND` line. The platform works figures out, posts and pays
 * out in background jobs, so here each is done once the dividend has been read again: a page sees it
 * under way first. The basis is always the paid amount today, which is enough for a screen.
 */

const BASE = '/api/v1/dividend-declarations';
const STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'POSTED', 'CANCELLED', 'REVERSED'];
const ROUTES = ['SAVINGS', 'CASH', 'REINVEST', 'PAYABLE'];
const LIVE = STATUSES.slice(0, 4);
const RATE = /^\d{1,3}(\.\d{1,4})?$/;
const MAX_FILE = 5 * 1024 * 1024;

const notFound = () => problem(404, 'resource_not_found', 'The requested resource was not found.');
const conflict = (code: string) => refuse(409, `dividend_${code}`, 'Not possible now.');

function caller(context: RouteContext, code: string): AccessContext {
  const access = requireContext(context);
  requireAuthority(access, [code]);
  requireTenantContext(access);
  requirePermission(access, code);
  return access;
}

const rowsOf = (state: RunState) => (state.dividends ??= []);

function dividendOf(context: RouteContext): FakeDividend {
  const id = context.params.dividend_id ?? '';
  if (!UUID.test(id)) throw invalidParameter('dividend_id');
  const found = rowsOf(context.state).find((dividend) => dividend.id === id);
  if (!found) throw notFound();
  return found;
}

function sourceOf(state: RunState, { appropriationId }: Pick<FakeDividend, 'appropriationId'>) {
  const item = itemsOf(state).find(({ id }) => id === appropriationId);
  const line = item?.lines.find(({ kind }) => kind === 'DIVIDEND');
  return item?.status === 'POSTED' && line ? { item, amount: cents(line.amount) } : null;
}

/** What each open account earns, in cents. */
function allocations(state: RunState, dividend: FakeDividend) {
  const tax = Number(taxPercent(state, dividend) ?? 0);
  return (state.shareAccounts ?? [])
    .flatMap((account) => {
      const rate = dividend.rates.find(({ productId }) => productId === account.productId);
      const basis = sumOf(movementsOf(state, account.id));
      const gross = Math.round((basis * Number(rate?.percent ?? 0)) / 100);
      if (gross === 0 || account.closedOn !== null) return [];
      const withheld = Math.round((gross * tax) / 100);
      const arrears = Math.min(gross - withheld, cents(state.dividendArrears?.[account.id] ?? '0'));
      return [{ account, basis, gross, tax: withheld, arrears, net: gross - withheld - arrears }];
    })
    .sort((a, b) => a.account.accountNumber.localeCompare(b.account.accountNumber));
}
type Allocation = ReturnType<typeof allocations>[number];

const total = (rows: readonly Allocation[], of: (row: Allocation) => number) =>
  rows.reduce((sum, row) => sum + of(row), 0);
const isPosted = ({ status }: FakeDividend) => status === 'POSTED' || status === 'REVERSED';
/** The pack's tax, `null` where it states none; fixed by the approval. */
const taxPercent = (state: RunState, dividend: FakeDividend): string | null =>
  dividend.taxPercent ?? state.dividendPack?.taxPercent ?? null;

function wire(state: RunState, dividend: FakeDividend) {
  const source = sourceOf(state, dividend);
  const declared = dividend.worked
    ? total(allocations(state, dividend), ({ gross }) => gross)
    : null;
  return {
    id: dividend.id,
    appropriation_id: dividend.appropriationId,
    status: dividend.status,
    basis: 'YEAR_END_BALANCE',
    eligibility: 'HOLDER_AT_YEAR_END',
    bylaw_version_id: '5c900000-0000-4000-8000-000000000001',
    rates: dividend.rates.map(({ productId, percent }) => ({
      share_product_id: productId,
      rate_percent: Number(percent).toFixed(4),
    })),
    computing: dividend.status === 'DRAFT' && !dividend.worked,
    total_declared: declared === null ? null : wireAmount(declared),
    source:
      source === null
        ? null
        : {
            year_end_date: wireOfIso(source.item.yearEndDate),
            agm_date: wireOfIso(source.item.agmDate),
            currency_code: 'KES',
            amount: wireAmount(source.amount),
            residue: declared === null ? null : wireAmount(source.amount - declared),
          },
    capital_evidence_attached: dividend.evidence !== null,
    decision: {
      regulator_approval_reference: dividend.regulatorReference,
      submitted_by: dividend.submittedBy,
      submitted_at: dividend.submittedAt,
      return_reason: dividend.returnReason,
      approved_by: dividend.approvedBy,
      approved_at: dividend.approvedAt,
      self_approved:
        dividend.approvedBy !== null &&
        [dividend.createdBy, dividend.submittedBy].includes(dividend.approvedBy),
      withholding_tax_percent: dividend.taxPercent,
      deducts_share_arrears:
        dividend.taxPercent === null ? null : state.dividendArrears !== undefined,
      reversed_by: dividend.reversedBy,
      reversed_at: dividend.reversedAt,
      reversal_reason: dividend.reversalReason,
    },
    created_by: dividend.createdBy,
    created_at: dividend.createdAt,
    row_version: 0,
  };
}

/** Ends a job after the read that saw it under way. */
function advance(dividend: FakeDividend): void {
  if (dividend.status === 'DRAFT') dividend.worked = true;
  if (dividend.status === 'APPROVED') dividend.status = 'POSTED';
}

function list(context: RouteContext): void {
  caller(context, 'dividend.view');
  const status = context.query.get('status');
  if (status !== null && !STATUSES.includes(status)) throw invalidParameter('status');
  const rows = rowsOf(context.state)
    .filter((dividend) => status === null || dividend.status === status)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const page = pageOf(rows, context.query);
  sendJson(context.res, 200, {
    ...page,
    items: page.items.map((dividend) => wire(context.state, dividend)),
  });
}

function read(context: RouteContext): void {
  caller(context, 'dividend.view');
  const dividend = dividendOf(context);
  sendJson(context.res, 200, wire(context.state, dividend));
  advance(dividend);
}

const paidRoute = (dividend: FakeDividend, { id }: FakeShareAccount) => dividend.paid[id] ?? null;

/** What a paid account is still owed: nothing once it became shares, the rest where only unpaid
 * shares were bought, and all of it where nothing was paid. */
function owedOn(dividend: FakeDividend, row: Allocation): number {
  const route = paidRoute(dividend, row.account);
  if (route === null) return row.net + row.arrears;
  return route === 'PAYABLE' ? row.net : 0;
}

function totals(context: RouteContext): void {
  caller(context, 'dividend.view');
  const { state } = context;
  const dividend = dividendOf(context);
  const rows = dividend.worked ? allocations(state, dividend) : [];
  const percent = taxPercent(state, dividend);
  const posted = isPosted(dividend);
  const gross = total(rows, (row) => row.gross);
  const tax = total(rows, (row) => row.tax);
  const owed = rows.filter((row) => owedOn(dividend, row) > 0);
  sendJson(context.res, 200, {
    currency_code: 'KES',
    gross: { accounts: rows.length, amount: wireAmount(gross) },
    withholding_tax_percent: percent,
    withholding_tax: percent === null ? null : wireAmount(tax),
    after_tax: percent === null ? null : wireAmount(gross - tax),
    deducts_share_arrears: posted ? state.dividendArrears !== undefined : null,
    arrears_to_shares: posted ? wireAmount(total(rows, (row) => row.arrears)) : null,
    net: posted ? wireAmount(total(rows, (row) => row.net)) : null,
    paid_out: ROUTES.flatMap((name) => {
      const paid = rows.filter(({ account }) => paidRoute(dividend, account) === name);
      return paid.length === 0
        ? []
        : [
            {
              route: name,
              accounts: paid.length,
              amount: wireAmount(
                total(paid, (row) => row.net + row.arrears - owedOn(dividend, row)),
              ),
            },
          ];
    }),
    still_owed:
      dividend.status === 'POSTED'
        ? {
            accounts: owed.length,
            amount: wireAmount(total(owed, (row) => owedOn(dividend, row))),
          }
        : null,
  });
}

function listAllocations(context: RouteContext): void {
  caller(context, 'dividend.view');
  const { state, query } = context;
  const dividend = dividendOf(context);
  const route = query.get('payout_route');
  if (route !== null && !ROUTES.includes(route)) throw invalidParameter('payout_route');
  const posted = isPosted(dividend);
  const rows = (dividend.worked ? allocations(state, dividend) : []).filter(
    ({ account }) => route === null || paidRoute(dividend, account) === route,
  );
  const page = pageOf(rows, query);
  sendJson(context.res, 200, {
    ...page,
    items: page.items.map((row) => {
      const account = wireAccount(state, row.account);
      const paid = paidRoute(dividend, row.account);
      const settled = (units: number) => (posted ? wireAmount(units) : null);
      return {
        id: `5c${row.account.id.slice(2)}`,
        share_account_id: row.account.id,
        account_number: row.account.accountNumber,
        member_id: row.account.memberId,
        share_product_code: account.product_code,
        currency_code: account.currency_code,
        basis_amount: wireAmount(row.basis),
        gross: wireAmount(row.gross),
        status:
          dividend.status === 'REVERSED'
            ? 'REVERSED'
            : !posted
              ? 'COMPUTED'
              : paid === null
                ? 'POSTED'
                : 'ROUTED',
        withholding_tax: settled(row.tax),
        arrears_to_shares: settled(row.arrears),
        net: settled(row.net),
        journal_entry_id: null,
        tax_journal_entry_id: null,
        payout_route: paid,
      };
    }),
  });
}

function ratesOf(state: RunState, value: unknown): FakeDividend['rates'] {
  const invalid = () => refuse(422, 'dividend_rates_invalid', 'The rates are not valid.');
  if (!Array.isArray(value) || value.length === 0 || value.length > 50) throw invalid();
  const rates = value.map((entry: unknown) => {
    const body = objectBody(entry, ['share_product_id', 'rate_percent']);
    const productId = stringField(body, 'share_product_id', { required: true }) ?? '';
    const percent = stringField(body, 'rate_percent', { required: true }) ?? '';
    if (!RATE.test(percent) || Number(percent) > 100) throw invalid();
    if (!state.shareProducts?.some(({ id }) => id === productId)) {
      throw refuse(422, 'dividend_product_unknown', 'The product does not exist.');
    }
    return { productId, percent };
  });
  if (new Set(rates.map(({ productId }) => productId)).size !== rates.length) throw invalid();
  return rates;
}

async function declare(context: RouteContext): Promise<void> {
  const access = caller(context, 'dividend.prepare');
  const { state } = context;
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['appropriation_id', 'rates']);
  const appropriationId = stringField(body, 'appropriation_id', { required: true }) ?? '';
  const rates = ratesOf(state, body.rates);
  sendIdempotent(
    context,
    raw,
    () => {
      if (sourceOf(state, { appropriationId }) === null) {
        throw refuse(422, 'dividend_not_appropriated', 'Nothing is set aside for a dividend.');
      }
      const taken = rowsOf(state).some(
        (dividend) =>
          dividend.appropriationId === appropriationId && LIVE.includes(dividend.status),
      );
      if (taken) throw conflict('already_declared');
      const dividend: FakeDividend = {
        id: randomUUID(),
        appropriationId,
        status: 'DRAFT',
        rates,
        worked: false,
        evidence: null,
        regulatorReference: null,
        taxPercent: null,
        returnReason: null,
        submittedBy: null,
        submittedAt: null,
        approvedBy: null,
        approvedAt: null,
        reversedBy: null,
        reversedAt: null,
        reversalReason: null,
        paid: {},
        createdBy: access.claims.userId,
        createdAt: new Date().toISOString(),
      };
      rowsOf(state).push(dividend);
      return stateWire(dividend);
    },
    201,
  );
}

const stateWire = ({ id, status, worked }: FakeDividend) => ({
  id,
  status,
  computing: status === 'DRAFT' && !worked,
  row_version: 0,
});

type Act = (scene: {
  dividend: FakeDividend;
  access: AccessContext;
  state: RunState;
  body: Record<string, unknown>;
}) => void;

/** One mutation of a dividend: its permission, its body's keys, and what it does. */
function mutation(
  method: 'POST' | 'PUT',
  verb: string,
  code: string,
  keys: readonly string[],
  apply: Act,
): Route {
  return route(method, `${BASE}/:dividend_id/${verb}`, async (context) => {
    const access = caller(context, code);
    const raw = await readBody(context.req);
    const body = objectBody(raw ?? {}, keys);
    const dividend = dividendOf(context);
    sendIdempotent(context, raw, () => {
      apply({ dividend, access, state: context.state, body });
      return stateWire(dividend);
    });
  });
}

function requireDraft({ status }: FakeDividend): void {
  if (status !== 'DRAFT') throw conflict('not_draft');
}

const makes = ({ createdBy, submittedBy }: FakeDividend, { claims }: AccessContext) =>
  createdBy === claims.userId || submittedBy === claims.userId;
const selfDecision = () => refuse(403, 'dividend_self_decision', 'Someone else must decide.');
const secondPerson = (state: RunState, access: AccessContext) =>
  makerCheckerRequired(state, access.organisation.id, 'require_maker_checker_for_dividends');

/** `DividendGates`: judged at the submission and again at the approval. */
function requireGates(state: RunState, dividend: FakeDividend, reference: string | null): void {
  const source = sourceOf(state, dividend);
  if (source === null) {
    throw refuse(422, 'dividend_not_appropriated', 'Nothing is set aside for a dividend.');
  }
  const gross = dividend.worked ? total(allocations(state, dividend), (row) => row.gross) : 0;
  if (gross === 0) throw conflict('not_computed');
  if (gross > source.amount) {
    throw refuse(422, 'dividend_exceeds_appropriation', 'More than was set aside.');
  }
  if (dividend.evidence === null) throw conflict('capital_evidence_missing');
  if (state.dividendPack?.regulatorRequired === true && reference === null) {
    throw refuse(422, 'dividend_regulator_approval_required', 'A reference is needed.');
  }
  if (taxPercent(state, dividend) === null) {
    throw problem(422, 'regulatory.parameter_missing', 'The pack does not state the tax.');
  }
}

async function attach(context: RouteContext): Promise<void> {
  caller(context, 'dividend.prepare');
  const file = await readRawBody(context.req);
  const dividend = dividendOf(context);
  const contentType = context.req.headers['content-type'] ?? '';
  const refused = (status: number, code: string) => problem(status, code, 'Not accepted.');
  if (file.length > MAX_FILE) throw refused(413, 'request_body_too_large');
  const content = file.toString('base64');
  sendIdempotent(context, [contentType, content], () => {
    requireDraft(dividend);
    if (file.length === 0) throw refused(422, 'document_store.empty');
    const start = FILE_STARTS[contentType];
    if (!start) throw refused(422, 'document_store.type_not_allowed');
    if (start.some((byte, index) => file[index] !== byte)) {
      throw refused(422, 'document_store.content_mismatch');
    }
    dividend.evidence = { contentType, content };
    return stateWire(dividend);
  });
}

function download(context: RouteContext): void {
  caller(context, 'dividend.view');
  const { evidence } = dividendOf(context);
  if (evidence === null) throw notFound();
  sendFile(context, evidence);
}

const now = () => new Date().toISOString();

export const dividendRoutes: Route[] = [
  route('GET', BASE, list),
  route('POST', BASE, declare),
  route('GET', `${BASE}/:dividend_id`, read),
  route('GET', `${BASE}/:dividend_id/totals`, totals),
  route('GET', `${BASE}/:dividend_id/allocations`, listAllocations),
  route('GET', `${BASE}/:dividend_id/capital-evidence`, download),
  route('POST', `${BASE}/:dividend_id/capital-evidence`, attach),
  mutation('PUT', 'rates', 'dividend.prepare', ['rates'], ({ dividend, state, body }) => {
    const rates = ratesOf(state, body.rates);
    requireDraft(dividend);
    dividend.rates = rates;
    dividend.worked = false;
  }),
  mutation('POST', 'compute', 'dividend.prepare', [], ({ dividend }) => {
    requireDraft(dividend);
    dividend.worked = false;
  }),
  mutation('POST', 'cancel', 'dividend.prepare', [], ({ dividend }) => {
    requireDraft(dividend);
    dividend.status = 'CANCELLED';
  }),
  mutation(
    'POST',
    'submit',
    'dividend.prepare',
    ['regulator_approval_reference'],
    ({ dividend, access, state, body }) => {
      const reference = stringField(body, 'regulator_approval_reference', { required: false });
      requireDraft(dividend);
      requireGates(state, dividend, reference);
      dividend.status = 'PENDING_APPROVAL';
      dividend.regulatorReference = reference;
      dividend.returnReason = null;
      dividend.submittedBy = access.claims.userId;
      dividend.submittedAt = now();
    },
  ),
  mutation('POST', 'withdraw', 'dividend.prepare', [], ({ dividend, access }) => {
    if (dividend.status !== 'PENDING_APPROVAL') throw conflict('not_pending');
    if (dividend.submittedBy !== access.claims.userId) {
      throw refuse(403, 'dividend_not_submitter', 'Only its submitter withdraws it.');
    }
    dividend.status = 'DRAFT';
  }),
  mutation('POST', 'return', 'dividend.approve', ['reason'], ({ dividend, access, body }) => {
    const reason = reasonField(body, true);
    if (dividend.status !== 'PENDING_APPROVAL') throw conflict('not_pending');
    if (makes(dividend, access)) throw selfDecision();
    dividend.status = 'DRAFT';
    dividend.returnReason = reason;
  }),
  mutation('POST', 'approve', 'dividend.approve', [], ({ dividend, access, state }) => {
    if (dividend.status !== 'PENDING_APPROVAL') throw conflict('not_pending');
    if (makes(dividend, access) && secondPerson(state, access)) throw selfDecision();
    requireGates(state, dividend, dividend.regulatorReference);
    dividend.status = 'APPROVED';
    dividend.taxPercent = taxPercent(state, dividend);
    dividend.approvedBy = access.claims.userId;
    dividend.approvedAt = now();
  }),
  // What became shares isn't added to the accounts: the figures here are worked out from them.
  mutation('POST', 'pay-out', 'dividend.approve', [], ({ dividend, state }) => {
    if (dividend.status !== 'POSTED') throw conflict('not_posted');
    const rows = allocations(state, dividend);
    if (rows.every((row) => owedOn(dividend, row) === 0)) throw conflict('nothing_to_pay');
    for (const { account, arrears } of rows) {
      if (account.payoutRoute === 'REINVEST') dividend.paid[account.id] = 'REINVEST';
      else if (arrears > 0) dividend.paid[account.id] = 'PAYABLE';
    }
  }),
  mutation('POST', 'reverse', 'dividend.approve', ['reason'], (scene) => {
    const { dividend, access, state, body } = scene;
    const reason = reasonField(body, true);
    requirePermission(access, 'journal.reverse');
    if (dividend.status !== 'POSTED') throw conflict('not_posted');
    if (dividend.approvedBy === access.claims.userId) throw selfDecision();
    if (makes(dividend, access) && secondPerson(state, access)) throw selfDecision();
    if (Object.keys(dividend.paid).length > 0) throw conflict('not_reversible');
    dividend.status = 'REVERSED';
    dividend.reversedBy = access.claims.userId;
    dividend.reversedAt = now();
    dividend.reversalReason = reason;
  }),
];
