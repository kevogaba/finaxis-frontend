import {
  requireAuthority,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { isOfFamily, openingDepositTotals } from '../deposit-openings.mts';
import type { OpeningFamily } from '../deposit-openings.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField, UUID } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { atStorageScale, isoOfWire, wireOfIso } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import { atCents } from '../share-openings.mts';
import type {
  FakeDepositOpeningLine,
  FakeDepositProduct,
  FakeMember,
  RunState,
} from '../state.mts';
import { batchOr404, makersDraft } from './opening-balances.mts';

/**
 * What members' deposits and savings held when the society moved in (platform #591 and #601,
 * `BosaOpeningController` and `SavingsOpeningController`): the lines of one opening batch, their
 * totals and their import from a file. Mirrors the platform's answers and check order. Not
 * modelled: a closed account, and a product without approved terms.
 */

const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
const PERCENT = /^\d{1,3}(\.\d{1,6})?$/;
const OLD_NUMBER = /^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,59}$/;
const INSTRUCTIONS = ['ROLL_PRINCIPAL', 'ROLL_ALL', 'TO_SAVINGS', 'PAY_OUT', 'HOLD'];
const MAX_ROWS = 2000;
const MAX_LISTED = 500;

const COLUMNS: Record<OpeningFamily, readonly string[]> = {
  bosa: ['member_number', 'product_code', 'amount', 'monthly_amount'],
  savings: [
    ...['member_number', 'product_code', 'old_account_number', 'amount', 'last_activity_on'],
    ...['accrued_interest', 'rate_percent', 'placed_on', 'matures_on', 'instruction'],
  ],
};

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

type Statement = Omit<FakeDepositOpeningLine, 'batchId' | 'branchId'>;

const linesOf = (state: RunState) => (state.depositOpeningLines ??= []);
const productsOf = (state: RunState, family: OpeningFamily): FakeDepositProduct[] =>
  (state.depositProducts ?? []).filter(({ id }) => isOfFamily(state, id, family));
const keyOf = (line: Pick<Statement, 'productId' | 'oldAccountNumber' | 'memberId'>) =>
  `${line.productId} ${line.oldAccountNumber ?? line.memberId}`;
const removes = (line: Statement) => Number(line.amount) === 0;

function termFits(line: Statement, type: string, openingDate: string): boolean {
  const { term } = line;
  const fixed = type === 'FIXED';
  if (term === null) return !fixed && type !== 'CALL';
  return (
    (fixed || type === 'CALL') &&
    (term.maturesOn !== null) === fixed &&
    (term.instruction ?? '').startsWith('ROLL') === fixed &&
    Number(term.ratePercent) <= 100 &&
    term.placedOn <= openingDate &&
    (term.maturesOn === null || term.maturesOn > openingDate)
  );
}

/** `DepositOpeningJudge`: each line's first fault, by its place. */
function judge(
  state: RunState,
  family: OpeningFamily,
  lines: readonly Statement[],
  openingDate: string,
) {
  const products = productsOf(state, family);
  const seen = new Set<string>();
  const cents = (amount: string | null) =>
    amount === null || /^0*$/.test((amount.split('.')[1] ?? '').slice(2));
  const faultOf = (line: Statement): string | null => {
    const product = products.find(({ id }) => id === line.productId);
    if (!product) return 'product_unknown';
    if (!removes(line) && !termFits(line, product.productType, openingDate)) {
      return 'opening_term_invalid';
    }
    if ((line.oldAccountNumber === null) !== (family === 'bosa')) return 'opening_line_invalid';
    if (seen.has(keyOf(line))) return 'opening_line_repeated';
    seen.add(keyOf(line));
    if (![line.amount, line.monthlyAmount, line.accruedInterest].every(cents)) {
      return 'amount_invalid';
    }
    if (line.lastActivityOn !== null && line.lastActivityOn > openingDate) {
      return 'opening_last_use_invalid';
    }
    if (removes(line)) return null;
    const member = state.members?.find(({ id }) => id === line.memberId);
    return member && staying(member) ? null : 'member_not_eligible';
  };
  return lines.flatMap((line, index) => {
    const fault = faultOf(line);
    return fault === null ? [] : [{ index, code: `deposits.${fault}` }];
  });
}

const scaled = (amount: string | null) =>
  amount === null || Number(amount) === 0 ? null : atStorageScale(amount);

/** What the lines would be once `stated` replaces what is there for the same accounts. */
function linesAfter(state: RunState, batchId: string, stated: readonly Statement[]) {
  const named = new Set(stated.map(keyOf));
  const kept = linesOf(state).filter((line) => line.batchId !== batchId || !named.has(keyOf(line)));
  const added = stated
    .filter((line) => !removes(line))
    .map((line) => ({
      ...line,
      batchId,
      branchId: state.members?.find(({ id }) => id === line.memberId)?.homeBranchId ?? '',
      amount: atStorageScale(line.amount),
      monthlyAmount: line.monthlyAmount === null ? null : atStorageScale(line.monthlyAmount),
      accruedInterest: scaled(line.accruedInterest),
    }));
  return [...kept, ...added];
}

const wireDay = (iso: string | null) => (iso === null ? null : wireOfIso(iso));
const money = (amount: string | null) => (amount === null ? null : atCents(amount));

function lineWire(state: RunState, family: OpeningFamily, line: FakeDepositOpeningLine) {
  const common = {
    member_id: line.memberId,
    product_code: state.depositProducts?.find(({ id }) => id === line.productId)?.code ?? '',
    branch_id: line.branchId,
    amount: atCents(line.amount),
    currency_code: 'KES',
    account_number: null,
  };
  if (family === 'bosa') {
    return {
      ...common,
      bosa_product_id: line.productId,
      monthly_amount: money(line.monthlyAmount),
      bosa_account_id: null,
    };
  }
  return {
    ...common,
    savings_product_id: line.productId,
    old_account_number: line.oldAccountNumber,
    last_activity_on: wireDay(line.lastActivityOn),
    accrued_interest: money(line.accruedInterest),
    term: line.term && {
      rate_percent: line.term.ratePercent,
      placed_on: wireOfIso(line.term.placedOn),
      matures_on: wireDay(line.term.maturesOn),
      instruction: line.term.instruction,
    },
    savings_account_id: null,
  };
}

function readLine(family: OpeningFamily, entry: unknown): Statement {
  const idKey = family === 'bosa' ? 'bosa_product_id' : 'savings_product_id';
  const line = objectBody(entry, [
    ...['member_id', idKey, 'amount'],
    ...(family === 'bosa'
      ? ['monthly_amount']
      : ['old_account_number', 'last_activity_on', 'accrued_interest', 'term']),
  ]);
  const text = (from: Record<string, unknown>, key: string, pattern?: RegExp) => {
    const value = stringField(from, key, { required: false });
    if (value !== null && pattern && !pattern.test(value)) throw invalid();
    return value;
  };
  const need = (value: string | null) => {
    if (value === null) throw invalid();
    return value;
  };
  const day = (from: Record<string, unknown>, key: string) => {
    const value = text(from, key);
    return value === null ? null : need(isoOfWire(value));
  };
  const term =
    line.term === undefined || line.term === null
      ? null
      : objectBody(line.term, ['rate_percent', 'placed_on', 'matures_on', 'instruction']);
  return {
    memberId: need(text(line, 'member_id', UUID)),
    productId: need(text(line, idKey, UUID)),
    amount: need(text(line, 'amount', AMOUNT)),
    monthlyAmount: family === 'bosa' ? text(line, 'monthly_amount', AMOUNT) : null,
    oldAccountNumber: family === 'bosa' ? null : need(text(line, 'old_account_number', OLD_NUMBER)),
    lastActivityOn: family === 'bosa' ? null : day(line, 'last_activity_on'),
    accruedInterest: family === 'bosa' ? null : text(line, 'accrued_interest', AMOUNT),
    term: term && {
      ratePercent: need(text(term, 'rate_percent', PERCENT)),
      placedOn: need(day(term, 'placed_on')),
      maturesOn: day(term, 'matures_on'),
      instruction: text(term, 'instruction'),
    },
  };
}

/** `PUT .../lines`: the accounts named are replaced, every other stays. */
const putLines = (family: OpeningFamily) => async (context: RouteContext) => {
  const access = caller(context, 'opening_balance.prepare');
  const body = objectBody(await readBody(context.req), ['lines']);
  if (!Array.isArray(body.lines) || body.lines.length < 1 || body.lines.length > 500) {
    throw invalid();
  }
  const stated = body.lines.map((entry: unknown) => readLine(family, entry));
  sendIdempotent(context, body, () => {
    const { state } = context;
    const batch = makersDraft(context, access);
    const [fault] = judge(state, family, stated, batch.openingDate);
    if (fault) {
      const detail = 'The line is not valid.';
      throw problem(422, fault.code, detail, [
        { field: `lines[${String(fault.index)}]`, code: fault.code, message: detail },
      ]);
    }
    state.depositOpeningLines = linesAfter(state, batch.id, stated);
    return {
      opening_balance_batch_id: batch.id,
      totals: openingDepositTotals(state, state.depositOpeningLines, batch.id, family),
    };
  });
};

interface Row {
  row: number;
  cells: Record<string, string>;
}

/** The first thing wrong with the cells of a row, in the order of the columns. */
function cellProblem(cells: Record<string, string>): string | null {
  const reads: Record<string, [RegExp | null, string]> = {
    old_account_number: [OLD_NUMBER, 'old_number_invalid'],
    amount: [AMOUNT, 'amount_invalid'],
    monthly_amount: [AMOUNT, 'amount_invalid'],
    accrued_interest: [AMOUNT, 'amount_invalid'],
    rate_percent: [PERCENT, 'rate_invalid'],
  };
  const required = ['member_number', 'product_code', 'old_account_number', 'amount'];
  for (const [column, cell] of Object.entries(cells)) {
    if (cell === '') {
      if (required.includes(column)) return 'value_missing';
      continue;
    }
    const [pattern, code] = reads[column] ?? [null, ''];
    if (pattern && !pattern.test(cell)) return code;
    if (column.endsWith('_on') && isoOfWire(cell) === null) return 'date_invalid';
    if (column === 'instruction' && !INSTRUCTIONS.includes(cell)) return 'instruction_invalid';
  }
  return null;
}

/** `DepositOpeningCsv` and `DepositOpeningImportService`: each row's first problem, the header being
 * row 1. */
function readFile(state: RunState, family: OpeningFamily, csv: string, openingDate: string) {
  const columns = COLUMNS[family];
  const lines = csv.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
  const refused = (code: string) => ({ stated: [], rows: 0, problems: [{ row: 1, code }] });
  if (lines[0] !== columns.join(',')) return refused('header_invalid');
  const written = lines
    .map((line, index) => ({ line, row: index + 1 }))
    .slice(1)
    .filter(({ line }) => /[^,\s]/.test(line));
  if (written.length === 0) return refused('no_rows');
  if (written.length > MAX_ROWS) return refused('too_many_rows');

  const problems: { row: number; code: string }[] = [];
  const read = written.flatMap(({ line, row }): Row[] => {
    const cells = line.split(',').map((cell) => cell.trim());
    const named = Object.fromEntries(columns.map((column, at) => [column, cells[at] ?? '']));
    const code = line.includes('"')
      ? 'quote_not_supported'
      : cells.length !== columns.length
        ? 'column_count'
        : cellProblem(named);
    if (code === null) return [{ row, cells: named }];
    problems.push({ row, code });
    return [];
  });
  const matched = read.flatMap(({ row, cells }) => {
    const cell = (column: string) => (cells[column] === '' ? null : (cells[column] ?? null));
    const day = (column: string) => {
      const value = cell(column);
      return value === null ? null : isoOfWire(value);
    };
    const member = state.members?.find(
      (one) => one.memberNumber === cells.member_number && staying(one),
    );
    const product = productsOf(state, family).find(({ code }) => code === cells.product_code);
    const term = ['rate_percent', 'placed_on', 'matures_on', 'instruction'].some(cell);
    const half = term && !(cell('rate_percent') && cell('placed_on'));
    if (!member || !product || half) {
      problems.push({
        row,
        code: !member ? 'member_unknown' : !product ? 'product_unknown' : 'value_missing',
      });
      return [];
    }
    const line: Statement = {
      memberId: member.id,
      productId: product.id,
      amount: cells.amount ?? '',
      monthlyAmount: cell('monthly_amount'),
      oldAccountNumber: cell('old_account_number'),
      lastActivityOn: day('last_activity_on'),
      accruedInterest: cell('accrued_interest'),
      term: term
        ? {
            ratePercent: cells.rate_percent ?? '',
            placedOn: day('placed_on') ?? '',
            maturesOn: day('matures_on'),
            instruction: cell('instruction'),
          }
        : null,
    };
    return [{ row, line }];
  });
  const stated = matched.map(({ line }) => line);
  for (const { index, code } of judge(state, family, stated, openingDate)) {
    problems.push({ row: matched[index]?.row ?? 1, code });
  }
  return {
    stated,
    rows: written.length,
    problems: problems.sort((a, b) => a.row - b.row),
  };
}

/** `POST .../import`: checks the file and, when asked, loads all of its rows or none. */
const importFile = (family: OpeningFamily) => async (context: RouteContext) => {
  const access = caller(context, 'opening_balance.prepare');
  const body = objectBody(await readBody(context.req), ['csv', 'check_only']);
  const csv = stringField(body, 'csv', { required: true }) ?? '';
  const checkOnly = body.check_only;
  if (typeof checkOnly !== 'boolean' || csv === '' || csv.length > 300_000) throw invalid();
  sendIdempotent(context, body, () => {
    const { state } = context;
    const batch = makersDraft(context, access);
    const { stated, rows, problems } = readFile(state, family, csv, batch.openingDate);
    const clean = problems.length === 0;
    const loaded = clean && !checkOnly;
    const own = linesAfter({ ...state, depositOpeningLines: [] }, batch.id, stated);
    if (loaded) state.depositOpeningLines = linesAfter(state, batch.id, stated);
    return {
      loaded,
      row_count: rows,
      problem_count: problems.length,
      problems: problems.slice(0, MAX_LISTED),
      file_totals: clean ? openingDepositTotals(state, own, batch.id, family) : [],
      totals: loaded ? openingDepositTotals(state, linesOf(state), batch.id, family) : [],
    };
  });
};

function readBatchId(context: RouteContext): string {
  caller(context, 'opening_balance.view');
  const id = context.params.batch_id ?? '';
  if (!UUID.test(id)) throw problem(400, 'invalid_parameter', 'The batch id is not valid.');
  return batchOr404(context.state, id.toLowerCase()).id;
}

function routesOf(family: OpeningFamily): Route[] {
  const base = `/api/v1/deposits/${family}-openings/:batch_id`;
  return [
    route('GET', `${base}/lines`, (context) => {
      const { state } = context;
      const batchId = readBatchId(context);
      const stem = (line: FakeDepositOpeningLine) =>
        `${state.members?.find(({ id }) => id === line.memberId)?.memberNumber ?? ''} ${keyOf(line)}`;
      const rows = linesOf(state)
        .filter((line) => line.batchId === batchId && isOfFamily(state, line.productId, family))
        .sort((a, b) => stem(a).localeCompare(stem(b)))
        .map((line) => lineWire(state, family, line));
      sendJson(context.res, 200, pageOf(rows, context.query));
    }),
    route('GET', `${base}/totals`, (context) => {
      const batchId = readBatchId(context);
      sendJson(context.res, 200, {
        opening_balance_batch_id: batchId,
        totals: openingDepositTotals(context.state, linesOf(context.state), batchId, family),
      });
    }),
    route('PUT', `${base}/lines`, putLines(family)),
    route('POST', `${base}/import`, importFile(family)),
  ];
}

export const depositOpeningRoutes: Route[] = [...routesOf('bosa'), ...routesOf('savings')];
