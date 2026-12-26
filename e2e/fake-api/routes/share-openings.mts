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
import { atStorageScale, isoOfWire, sumAtStorageScale, wireOfIso } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import { atCents, openingShareTotals } from '../share-openings.mts';
import type { FakeMember, FakeShareOpeningLine, FakeShareProduct, RunState } from '../state.mts';
import { batchOr404, makersDraft } from './opening-balances.mts';

/**
 * What members had paid for shares when the society moved in (platform #557 and #563,
 * `ShareOpeningController`): the lines of one opening batch, their totals and their import from a
 * file. Mirrors the platform's answers and check order. Not modelled: a closed share account, which
 * nothing in the run can cause.
 */

const BASE = '/api/v1/share-openings/:batch_id';
const HEADER = 'member_number,product_code,amount,first_paid_on';
const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
const MAX_ROWS = 2000;
const MAX_LISTED = 500;
const CENTS = 2;

const refuse = (index: number, code: string, detail: string) =>
  problem(422, `shares.${code}`, detail, [
    { field: `lines[${String(index)}]`, code, message: detail },
  ]);
const invalid = () => problem(400, 'validation_failed', 'Validation failed.');

function caller(context: RouteContext, permission: string): AccessContext {
  const access = requireContext(context);
  requireTenantContext(access);
  requireAuthority(access, [permission]);
  requirePermission(access, permission);
  return access;
}

/** An admitted member who is not leaving. */
const staying = (member: FakeMember) =>
  ['ACTIVE', 'DORMANT', 'SUSPENDED'].includes(member.status) && member.memberNumber !== null;

const fits = (amount: string) => /^0*$/.test((amount.split('.')[1] ?? '').slice(CENTS));

interface Statement {
  member: FakeMember;
  product: FakeShareProduct;
  amount: string;
  firstPaidOn: string | null;
}

const linesOf = (state: RunState) => (state.shareOpeningLines ??= []);

const isLineOf = (line: FakeShareOpeningLine, batchId: string, of: Statement) =>
  line.batchId === batchId && line.memberId === of.member.id && line.productId === of.product.id;

/** What the lines would be once `stated` replaces what is there for the same accounts. */
function linesAfter(
  state: RunState,
  batchId: string,
  stated: readonly Statement[],
): FakeShareOpeningLine[] {
  const lines = [...linesOf(state)];
  for (const each of stated) {
    const at = lines.findIndex((line) => isLineOf(line, batchId, each));
    const before = at === -1 ? undefined : lines[at];
    if (at !== -1) lines.splice(at, 1);
    if (Number(each.amount) === 0) continue;
    lines.push({
      ...(before ?? {
        accountId: randomUUID(),
        accountNumber: `${each.member.memberNumber ?? ''}-${each.product.code}`,
        batchId,
        memberId: each.member.id,
        productId: each.product.id,
        branchId: each.member.homeBranchId,
      }),
      amount: atStorageScale(each.amount),
      firstPaidOn: each.firstPaidOn,
    });
  }
  return lines;
}

function lineWire(state: RunState, line: FakeShareOpeningLine) {
  const product = state.shareProducts?.find(({ id }) => id === line.productId);
  return {
    share_account_id: line.accountId,
    account_number: line.accountNumber,
    member_id: line.memberId,
    share_product_id: line.productId,
    product_code: product?.code ?? '',
    branch_id: line.branchId,
    amount: atCents(line.amount),
    currency_code: 'KES',
    first_paid_on: line.firstPaidOn === null ? null : wireOfIso(line.firstPaidOn),
  };
}

/** `PUT .../lines`: the people named are replaced, everybody else stays. */
async function putLines(context: RouteContext): Promise<void> {
  const access = caller(context, 'opening_balance.prepare');
  const body = objectBody(await readBody(context.req), ['lines']);
  if (!Array.isArray(body.lines) || body.lines.length < 1 || body.lines.length > 500) {
    throw invalid();
  }
  const raw = body.lines.map((entry: unknown) => {
    const line = objectBody(entry, ['member_id', 'share_product_id', 'amount', 'first_paid_on']);
    const text = (key: string) => stringField(line, key, { required: true }) ?? '';
    const day = stringField(line, 'first_paid_on', { required: false });
    const read = {
      memberId: text('member_id'),
      productId: text('share_product_id'),
      amount: text('amount'),
      firstPaidOn: day === null ? null : isoOfWire(day),
    };
    if (!AMOUNT.test(read.amount) || (day !== null && read.firstPaidOn === null)) throw invalid();
    return read;
  });
  sendIdempotent(context, body, () => {
    const { state } = context;
    const batch = makersDraft(context, access);
    const seen = new Set<string>();
    const products = raw.map((line, index) => {
      const product = state.shareProducts?.find(({ id }) => id === line.productId);
      if (!product) throw refuse(index, 'opening_product_unknown', 'No share product has this id.');
      if (!fits(line.amount)) throw refuse(index, 'amount_invalid', 'The amount is not valid.');
      if (line.firstPaidOn !== null && line.firstPaidOn > batch.openingDate) {
        throw refuse(index, 'opening_first_payment_invalid', 'The payment is after the opening.');
      }
      const key = `${line.memberId} ${line.productId}`;
      if (seen.has(key)) throw refuse(index, 'opening_line_repeated', 'The member is repeated.');
      seen.add(key);
      return product;
    });
    const stated = raw.flatMap((line, index): Statement[] => {
      const member = state.members?.find(({ id }) => id === line.memberId);
      const product = products[index];
      if (member && product && (Number(line.amount) === 0 || staying(member))) {
        return [{ member, product, amount: line.amount, firstPaidOn: line.firstPaidOn }];
      }
      if (Number(line.amount) === 0) return [];
      throw refuse(index, 'member_not_eligible', 'Only an admitted member has shares to open.');
    });
    state.shareOpeningLines = linesAfter(state, batch.id, stated);
    return {
      opening_balance_batch_id: batch.id,
      totals: openingShareTotals(state.shareOpeningLines, batch.id),
    };
  });
}

interface RowProblem {
  row: number;
  code: string;
}

/** `ShareOpeningCsv` and `ShareOpeningMatcher`: each row's first problem, the header being row 1. */
function readFile(state: RunState, csv: string, openingDate: string) {
  const lines = csv.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
  const refused = (code: string) => ({ stated: [], rows: 0, problems: [{ row: 1, code }] });
  if (lines[0] !== HEADER) return refused('header_invalid');
  const rows = lines
    .map((line, index) => ({ line, row: index + 1 }))
    .slice(1)
    .filter(({ line }) => /[^,\s]/.test(line));
  if (rows.length === 0) return refused('no_rows');
  if (rows.length > MAX_ROWS) return refused('too_many_rows');
  const problems: RowProblem[] = [];
  const stated: (Statement & { row: number })[] = [];
  const seen = new Set<string>();
  const judge = (line: string, row: number): string | null => {
    const cells = line.split(',').map((cell) => cell.trim());
    const [number = '', code = '', amount = '', day = ''] = cells;
    if (line.includes('"')) return 'quote_not_supported';
    if (cells.length !== 4) return 'column_count';
    if (number === '' || code === '') return 'value_missing';
    if (!AMOUNT.test(amount)) return 'amount_invalid';
    const firstPaidOn = day === '' ? null : isoOfWire(day);
    if (day !== '' && firstPaidOn === null) return 'date_invalid';
    const member = state.members?.find((one) => one.memberNumber === number && staying(one));
    if (!member) return 'member_unknown';
    const product = state.shareProducts?.find((one) => one.code === code);
    if (!product) return 'product_unknown';
    if (!fits(amount)) return 'amount_invalid';
    if (firstPaidOn !== null && firstPaidOn > openingDate) return 'first_paid_after_opening';
    const key = `${member.id} ${product.id}`;
    if (seen.has(key)) return 'row_repeated';
    seen.add(key);
    stated.push({ member, product, amount, firstPaidOn, row });
    return null;
  };
  for (const { line, row } of rows) {
    const code = judge(line, row);
    if (code !== null) problems.push({ row, code });
  }
  return { stated, rows: rows.length, problems };
}

/** The rows whose member would then hold more of the capital than the pack allows. */
function rowsOverCap(
  after: readonly FakeShareOpeningLine[],
  stated: readonly (Statement & { row: number })[],
  capPercent: number,
): number[] {
  const sum = (lines: readonly FakeShareOpeningLine[]) =>
    BigInt(sumAtStorageScale(lines.map((line) => line.amount)).replace('.', ''));
  const capital = sum(after);
  return stated
    .filter(
      ({ member }) =>
        sum(after.filter((line) => line.memberId === member.id)) * BigInt(100) >
        capital * BigInt(capPercent),
    )
    .map(({ row }) => row);
}

/** `POST .../import`: checks the file and, when asked, loads all of its rows or none. */
async function importFile(context: RouteContext): Promise<void> {
  const access = caller(context, 'opening_balance.prepare');
  const body = objectBody(await readBody(context.req), ['csv', 'check_only']);
  const csv = stringField(body, 'csv', { required: true }) ?? '';
  const checkOnly = body.check_only;
  if (typeof checkOnly !== 'boolean' || csv === '' || csv.length > 300_000) throw invalid();
  sendIdempotent(context, body, () => {
    const { state } = context;
    const batch = makersDraft(context, access);
    const { stated, rows, problems } = readFile(state, csv, batch.openingDate);
    const clean = problems.length === 0;
    const after = clean ? linesAfter(state, batch.id, stated) : [];
    const cap = clean ? state.sharePack?.max_share_ownership_percent : undefined;
    const own = after.filter((line) => line.batchId === batch.id);
    const overCap = cap === undefined ? [] : rowsOverCap(own, stated, cap);
    if (clean && !checkOnly) state.shareOpeningLines = after;
    return {
      loaded: clean && !checkOnly,
      row_count: rows,
      problem_count: problems.length,
      problems: problems.slice(0, MAX_LISTED),
      over_cap_count: overCap.length,
      over_cap_rows: overCap.slice(0, MAX_LISTED),
      cap_checked: cap !== undefined,
      totals: openingShareTotals(after, batch.id),
    };
  });
}

function readBatchId(context: RouteContext): string {
  caller(context, 'opening_balance.view');
  const id = context.params.batch_id ?? '';
  if (!UUID.test(id)) throw problem(400, 'invalid_parameter', 'The batch id is not valid.');
  return batchOr404(context.state, id.toLowerCase()).id;
}

export const shareOpeningRoutes: Route[] = [
  route('GET', `${BASE}/lines`, (context) => {
    const batchId = readBatchId(context);
    const rows = linesOf(context.state)
      .filter((line) => line.batchId === batchId)
      .sort((a, b) => a.accountNumber.localeCompare(b.accountNumber))
      .map((line) => lineWire(context.state, line));
    sendJson(context.res, 200, pageOf(rows, context.query));
  }),
  route('GET', `${BASE}/totals`, (context) => {
    const batchId = readBatchId(context);
    sendJson(context.res, 200, {
      opening_balance_batch_id: batchId,
      totals: openingShareTotals(linesOf(context.state), batchId),
    });
  }),
  route('PUT', `${BASE}/lines`, putLines),
  route('POST', `${BASE}/import`, importFile),
];
