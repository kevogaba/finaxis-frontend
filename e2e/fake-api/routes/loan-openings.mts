import {
  requireAuthority,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField, UUID } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { atStorageScale, isoOfWire, wireOfIso } from '../ledger.mts';
import { openingLoanTotals } from '../loan-openings.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import { atCents } from '../share-openings.mts';
import type { FakeLoanOpeningLine, FakeMember, RunState } from '../state.mts';
import { batchOr404, makersDraft } from './opening-balances.mts';

/**
 * The loans that ran when the society moved in (platform #618, `LoanOpeningController`): the lines of
 * one opening batch, their totals and their import from a file. Mirrors the platform's answers and
 * check order. Not modelled: a loan that owes too little for its payments, what is kept back from the
 * member's deposits, and the batch's own lines for charges and penalties.
 */

const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
const PERCENT = /^\d{1,3}(\.\d{1,6})?$/;
const COUNT = /^\d{1,3}$/;
const OLD_NUMBER = /^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,59}$/;
const MAX_ROWS = 2000;
const MAX_LISTED = 500;

/** The file's columns and, but for the two that name the borrower and the product, the body's keys. */
const COLUMNS = [
  ...['member_number', 'product_code', 'old_loan_number', 'paid_out_on', 'original_principal'],
  ...['principal', 'accrued_interest', 'fees', 'penalties', 'principal_overdue'],
  ...['interest_overdue', 'overdue_since', 'annual_rate', 'instalments_left', 'next_due_on'],
  ...['times_restructured', 'pledged_amount'],
];
const MONEY = [
  ...['original_principal', 'principal', 'accrued_interest', 'fees', 'penalties'],
  ...['principal_overdue', 'interest_overdue', 'pledged_amount'],
];
const DAYS = ['paid_out_on', 'overdue_since', 'next_due_on'];
const REQUIRED = [
  ...['member_number', 'product_code', 'old_loan_number', 'paid_out_on', 'original_principal'],
  ...['principal', 'annual_rate', 'instalments_left'],
];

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

type Statement = Omit<FakeLoanOpeningLine, 'batchId' | 'branchId'>;

const linesOf = (state: RunState) => (state.loanOpeningLines ??= []);
const removes = (line: Statement) => Number(line.principal) === 0;

const moneyOf = (line: Statement) => [
  ...[line.originalPrincipal, line.principal, line.accruedInterest, line.fees, line.penalties],
  ...[line.principalOverdue, line.interestOverdue, line.pledgedAmount],
];
const fitsCents = (amount: string) => /^0*$/.test((amount.split('.')[1] ?? '').slice(2));
/** Only for comparing seeded and typed test amounts, all far below 2^53 cents. */
const most = (one: string, other: string) => Number(one) <= Number(other);

const amountsFit = (line: Statement) =>
  moneyOf(line).every(fitsCents) &&
  most(line.principal, line.originalPrincipal) &&
  most(line.principalOverdue, line.principal) &&
  most(line.interestOverdue, line.accruedInterest);

function datesFit(line: Statement, openingDate: string): boolean {
  const since = line.overdueSince;
  const late = Number(line.principalOverdue) + Number(line.interestOverdue) > 0;
  return (
    line.paidOutOn < openingDate &&
    (since !== null) === late &&
    (since === null || (since > line.paidOutOn && since <= openingDate))
  );
}

function instalmentsFit(line: Statement, openingDate: string): boolean {
  const allLate = most(line.principal, line.principalOverdue);
  return line.instalmentsLeft === 0
    ? line.nextDueOn === null && allLate && most(line.accruedInterest, line.interestOverdue)
    : line.instalmentsLeft <= 600 &&
        line.nextDueOn !== null &&
        line.nextDueOn > openingDate &&
        !allLate;
}

/** `LoanOpeningJudge`: each line's first fault, by its place. */
function judge(state: RunState, lines: readonly Statement[], openingDate: string) {
  const seen = new Set<string>();
  const faultOf = (line: Statement): string | null => {
    if (!state.loanProducts?.some(({ id }) => id === line.productId)) return 'product_unknown';
    if (!OLD_NUMBER.test(line.oldLoanNumber)) return 'number_invalid';
    if (seen.has(line.oldLoanNumber)) return 'number_repeated';
    seen.add(line.oldLoanNumber);
    if (removes(line)) return null;
    if (!amountsFit(line)) return 'amount_invalid';
    if (!datesFit(line, openingDate)) return 'date_invalid';
    if (!instalmentsFit(line, openingDate)) return 'instalments_invalid';
    if (Number(line.annualRate) > 200 || line.timesRestructured > 99) return 'loan_terms_invalid';
    if (state.loans?.some(({ loanNumber }) => loanNumber === line.oldLoanNumber)) {
      return 'number_taken';
    }
    const member = state.members?.find(({ id }) => id === line.memberId);
    if (!member || !staying(member)) return 'member_not_eligible';
    return state.loanProductVersions?.some(
      ({ productId, decision }) => productId === line.productId && decision.status === 'APPROVED',
    )
      ? null
      : 'terms_missing';
  };
  return lines.flatMap((line, index) => {
    const fault = faultOf(line);
    return fault === null ? [] : [{ index, code: `lending.opening_${fault}` }];
  });
}

/** What the lines would be once `stated` replaces what is there for the same loans. */
function linesAfter(state: RunState, batchId: string, stated: readonly Statement[]) {
  const named = new Set(stated.map(({ oldLoanNumber }) => oldLoanNumber));
  const kept = linesOf(state).filter(
    (line) => line.batchId !== batchId || !named.has(line.oldLoanNumber),
  );
  const added = stated
    .filter((line) => !removes(line))
    .map((line) => ({
      ...line,
      batchId,
      branchId: state.members?.find(({ id }) => id === line.memberId)?.homeBranchId ?? '',
      originalPrincipal: atStorageScale(line.originalPrincipal),
      principal: atStorageScale(line.principal),
      accruedInterest: atStorageScale(line.accruedInterest),
      fees: atStorageScale(line.fees),
      penalties: atStorageScale(line.penalties),
      principalOverdue: atStorageScale(line.principalOverdue),
      interestOverdue: atStorageScale(line.interestOverdue),
      pledgedAmount: atStorageScale(line.pledgedAmount),
    }));
  return [...kept, ...added];
}

const wireDay = (iso: string | null) => (iso === null ? null : wireOfIso(iso));

const lineWire = (state: RunState, line: FakeLoanOpeningLine) => ({
  member_id: line.memberId,
  loan_product_id: line.productId,
  product_code: state.loanProducts?.find(({ id }) => id === line.productId)?.code ?? '',
  branch_id: line.branchId,
  old_loan_number: line.oldLoanNumber,
  paid_out_on: wireOfIso(line.paidOutOn),
  currency_code: 'KES',
  original_principal: atCents(line.originalPrincipal),
  principal: atCents(line.principal),
  accrued_interest: atCents(line.accruedInterest),
  fees: atCents(line.fees),
  penalties: atCents(line.penalties),
  principal_overdue: atCents(line.principalOverdue),
  interest_overdue: atCents(line.interestOverdue),
  overdue_since: wireDay(line.overdueSince),
  annual_rate: line.annualRate,
  instalments_left: line.instalmentsLeft,
  next_due_on: wireDay(line.nextDueOn),
  times_restructured: line.timesRestructured,
  pledged_amount: atCents(line.pledgedAmount),
  loan_id: null,
});

/** A loan from its cells, already known to read: of a file's row, or of a body's line. */
function statementOf(
  cells: Record<string, string>,
  memberId: string,
  productId: string,
): Statement {
  const money = (key: string) => (cells[key] === '' ? '0' : (cells[key] ?? '0'));
  const day = (key: string) => isoOfWire(cells[key] ?? '');
  return {
    memberId,
    productId,
    oldLoanNumber: cells.old_loan_number ?? '',
    paidOutOn: day('paid_out_on') ?? '',
    originalPrincipal: money('original_principal'),
    principal: money('principal'),
    accruedInterest: money('accrued_interest'),
    fees: money('fees'),
    penalties: money('penalties'),
    principalOverdue: money('principal_overdue'),
    interestOverdue: money('interest_overdue'),
    overdueSince: day('overdue_since'),
    annualRate: cells.annual_rate ?? '0',
    instalmentsLeft: Number(cells.instalments_left),
    nextDueOn: day('next_due_on'),
    timesRestructured: Number(cells.times_restructured),
    pledgedAmount: money('pledged_amount'),
  };
}

/** The first thing wrong with the cells of a row, in the order of the columns. */
function cellProblem(cells: Record<string, string>): string | null {
  for (const [column, cell] of Object.entries(cells)) {
    if (cell === '') {
      if (REQUIRED.includes(column)) return 'value_missing';
      continue;
    }
    if (column === 'old_loan_number' && !OLD_NUMBER.test(cell)) return 'old_number_invalid';
    if (MONEY.includes(column) && !AMOUNT.test(cell)) return 'amount_invalid';
    if (column === 'annual_rate' && !PERCENT.test(cell)) return 'rate_invalid';
    if (['instalments_left', 'times_restructured'].includes(column) && !COUNT.test(cell)) {
      return 'count_invalid';
    }
    if (DAYS.includes(column) && isoOfWire(cell) === null) return 'date_invalid';
  }
  return null;
}

function readLine(entry: unknown): Statement {
  const named = ['member_id', 'loan_product_id'];
  const keys = COLUMNS.slice(2);
  const line = objectBody(entry, [...named, ...keys]);
  const cells = Object.fromEntries(
    keys.map((key) => {
      const value = line[key];
      if (value === undefined || value === null) return [key, ''];
      const counts = ['instalments_left', 'times_restructured'].includes(key);
      if (counts && typeof value === 'number') return [key, String(value)];
      if (counts || typeof value !== 'string') throw invalid();
      return [key, value];
    }),
  );
  if (cellProblem(cells) !== null) throw invalid();
  const [memberId, productId] = named.map((key) => {
    const value = stringField(line, key, { required: true }) ?? '';
    if (!UUID.test(value)) throw invalid();
    return value;
  });
  return statementOf(cells, memberId ?? '', productId ?? '');
}

/** `PUT .../lines`: the loans named are replaced, every other stays. */
async function putLines(context: RouteContext) {
  const access = caller(context, 'opening_balance.prepare');
  const body = objectBody(await readBody(context.req), ['lines']);
  if (!Array.isArray(body.lines) || body.lines.length < 1 || body.lines.length > 500) {
    throw invalid();
  }
  const stated = body.lines.map(readLine);
  sendIdempotent(context, body, () => {
    const { state } = context;
    const batch = makersDraft(context, access);
    const [fault] = judge(state, stated, batch.openingDate);
    if (fault) {
      const detail = 'The line is not valid.';
      throw problem(422, fault.code, detail, [
        { field: `lines[${String(fault.index)}]`, code: fault.code, message: detail },
      ]);
    }
    state.loanOpeningLines = linesAfter(state, batch.id, stated);
    return {
      opening_balance_batch_id: batch.id,
      totals: openingLoanTotals(state.loanOpeningLines, batch.id),
    };
  });
}

/** `LoanOpeningCsv` and `LoanOpeningImportService`: each row's first problem, the header being row 1. */
function readFile(state: RunState, csv: string, openingDate: string) {
  const lines = csv.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
  const refused = (code: string) => ({ stated: [], rows: 0, problems: [{ row: 1, code }] });
  if (lines[0] !== COLUMNS.join(',')) return refused('header_invalid');
  const written = lines
    .map((line, index) => ({ line, row: index + 1 }))
    .slice(1)
    .filter(({ line }) => /[^,\s]/.test(line));
  if (written.length === 0) return refused('no_rows');
  if (written.length > MAX_ROWS) return refused('too_many_rows');

  const problems: { row: number; code: string }[] = [];
  const matched = written.flatMap(({ line, row }) => {
    const cells = line.split(',').map((cell) => cell.trim());
    const named = Object.fromEntries(COLUMNS.map((column, at) => [column, cells[at] ?? '']));
    const member = state.members?.find(
      (one) => one.memberNumber === named.member_number && staying(one),
    );
    const product = state.loanProducts?.find(({ code }) => code === named.product_code);
    const code = line.includes('"')
      ? 'quote_not_supported'
      : cells.length !== COLUMNS.length
        ? 'column_count'
        : (cellProblem(named) ??
          (!member ? 'member_unknown' : !product ? 'product_unknown' : null));
    if (code === null && member && product) {
      return [{ row, line: statementOf(named, member.id, product.id) }];
    }
    problems.push({ row, code: code ?? '' });
    return [];
  });
  const stated = matched.map(({ line }) => line);
  for (const { index, code } of judge(state, stated, openingDate)) {
    problems.push({ row: matched[index]?.row ?? 1, code });
  }
  return { stated, rows: written.length, problems: problems.sort((a, b) => a.row - b.row) };
}

/** `POST .../import`: checks the file and, when asked, loads all of its rows or none. */
async function importFile(context: RouteContext) {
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
    const loaded = clean && !checkOnly;
    const own = linesAfter({ ...state, loanOpeningLines: [] }, batch.id, stated);
    if (loaded) state.loanOpeningLines = linesAfter(state, batch.id, stated);
    return {
      loaded,
      row_count: rows,
      problem_count: problems.length,
      problems: problems.slice(0, MAX_LISTED),
      file_totals: clean ? openingLoanTotals(own, batch.id) : [],
      totals: loaded ? openingLoanTotals(linesOf(state), batch.id) : [],
    };
  });
}

function readBatchId(context: RouteContext): string {
  caller(context, 'opening_balance.view');
  const id = context.params.batch_id ?? '';
  if (!UUID.test(id)) throw problem(400, 'invalid_parameter', 'The batch id is not valid.');
  return batchOr404(context.state, id.toLowerCase()).id;
}

const BASE = '/api/v1/loan-openings/:batch_id';

export const loanOpeningRoutes: Route[] = [
  route('GET', `${BASE}/lines`, (context) => {
    const { state } = context;
    const batchId = readBatchId(context);
    const rows = linesOf(state)
      .filter((line) => line.batchId === batchId)
      .sort((a, b) => a.oldLoanNumber.localeCompare(b.oldLoanNumber))
      .map((line) => lineWire(state, line));
    sendJson(context.res, 200, pageOf(rows, context.query));
  }),
  route('GET', `${BASE}/totals`, (context) => {
    const batchId = readBatchId(context);
    sendJson(context.res, 200, {
      opening_balance_batch_id: batchId,
      totals: openingLoanTotals(linesOf(context.state), batchId),
    });
  }),
  route('PUT', `${BASE}/lines`, putLines),
  route('POST', `${BASE}/import`, importFile),
];
