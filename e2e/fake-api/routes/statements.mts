import { createHash, randomUUID } from 'node:crypto';
import { requireContext, requirePermission, requireTenantContext } from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, readRawBody, sendJson } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeStatement, FakeStatementLine } from '../state.mts';
import { audit, pathId, refuse, writer } from './tills.mts';

/**
 * The statements of the bank accounts and floats (platform #571 and #579, V115,
 * `StatementUploadController` and `StatementImportController`), checked tenant-wide. Mirrors the
 * platform's status codes and check order.
 *
 * The jobs that read a file and match its lines run after the answer there; here a file is read
 * once its import was read while it is UPLOADED, with the seeded bank layout and a few of the
 * platform's checks. Not modelled: the ledger, the receipts that matching makes, and the profile
 * of the account.
 */

const UPLOAD = '/api/v1/tenant/settlement-accounts/:settlement_account_id/statement-imports';
const ALL = '/api/v1/tenant/statement-imports';
const ONE = `${ALL}/:statement_import_id`;
const VIEW = 'statement.view';
const IMPORT = 'statement.import';
const STATUSES = ['UPLOADED', 'PARSED', 'REFUSED', 'MATCHED'];
const RESULTS = ['UNMATCHED', 'MATCHED', 'CREATED_RECEIPT', 'EXPLAINED', 'IGNORED'];
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_DAYS = 366;
/** The seeded layout: three lines before the headings, and a total after the transactions. */
const HEADING = 3;

const wire = (statement: FakeStatement) => ({
  id: statement.id,
  settlement_account_id: statement.accountId,
  file_profile_id: statement.layoutId,
  period_from: dateOf(statement.from),
  period_to: dateOf(statement.to),
  status: statement.status,
  line_count: statement.lineCount,
  new_line_count: statement.newLineCount,
  closing_balance: statement.closingBalance,
  findings: statement.findings,
  uploaded_by: statement.uploadedBy,
  uploaded_at: statement.uploadedAt,
  row_version: statement.rowVersion,
});

const lineWire = (line: FakeStatementLine) => ({
  id: line.id,
  line_number: line.lineNumber,
  booked_on: dateOf(line.bookedOn),
  value_date: dateOf(line.bookedOn),
  direction: line.direction,
  amount: line.amount,
  reference: line.reference,
  details: line.details,
  counterparty: line.counterparty,
  member_number: line.memberNumber,
  match_status: line.result,
});

/** `yyyy-mm-dd` as the wire's `dd-MM-yyyy`, and back. */
const dateOf = (date: string) => date.split('-').reverse().join('-');

const statementsOf = ({ state, organisation }: AccessContext) =>
  (state.statements ??= []).filter(({ organisationId }) => organisationId === organisation.id);
const linesOf = ({ state }: AccessContext, statementId: string) =>
  (state.statementLines ??= []).filter((line) => line.statementId === statementId);

function reader(context: RouteContext): AccessContext {
  const access = requireContext(context);
  requireTenantContext(access);
  requirePermission(access, VIEW);
  return access;
}

function found(context: RouteContext, access: AccessContext): FakeStatement {
  const id = pathId(context, 'statement_import_id');
  const statement = statementsOf(access).find((one) => one.id === id);
  if (!statement) throw problem(404, 'resource_not_found', 'Not found.');
  return statement;
}

function oneOf({ query }: RouteContext, name: string, known: readonly string[]): string | null {
  const value = query.get(name);
  if (value !== null && !known.includes(value)) {
    throw problem(400, 'invalid_parameter', `Invalid ${name}.`);
  }
  return value;
}

function period(context: RouteContext, name: string): string {
  const value = context.query.get(name) ?? '';
  if (!/^\d{2}-\d{2}-\d{4}$/.test(value)) {
    throw problem(400, 'invalid_parameter', `The ${name} parameter is not a dd-MM-yyyy date.`);
  }
  return dateOf(value);
}

async function upload(context: RouteContext): Promise<void> {
  const access = writer(context, IMPORT);
  if (context.req.headers['content-type'] !== 'application/octet-stream') {
    throw problem(415, 'unsupported_media_type', 'Not supported.');
  }
  const file = await readRawBody(context.req);
  if (file.length > MAX_BYTES) throw problem(413, 'request_body_too_large', 'Too large.');
  const accountId = pathId(context, 'settlement_account_id');
  const [from, to] = [period(context, 'period_from'), period(context, 'period_to')];
  const digest = createHash('sha256').update(file).digest('hex');
  sendIdempotent(
    context,
    { accountId, from, to, digest },
    () => {
      requirePermission(access, IMPORT);
      if (from > to || (Date.parse(to) - Date.parse(from)) / 86_400_000 >= MAX_DAYS) {
        throw refuse(422, 'statement_period_invalid', 'A statement covers 1 to 366 days.');
      }
      const account = (access.state.settlementAccounts ?? []).find(
        ({ id, organisationId }) => id === accountId && organisationId === access.organisation.id,
      );
      if (!account) throw problem(404, 'resource_not_found', 'Not found.');
      if (account.status !== 'APPROVED') {
        throw refuse(409, 'settlement_account_not_approved', 'The account is not in use.');
      }
      if (account.statementProfileId === null) {
        throw refuse(409, 'statement_profile_missing', 'The account has no statement profile.');
      }
      const known = statementsOf(access).some(
        (one) => one.accountId === accountId && one.digest === digest && one.status !== 'REFUSED',
      );
      if (known) throw refuse(409, 'statement_duplicate', 'This file was already imported.');
      if (file.length === 0) throw problem(422, 'document_store.empty', 'The file is empty.');
      const content = file.toString('utf8');
      if (content.includes('\0')) {
        throw problem(422, 'document_store.content_mismatch', 'The file is not text.');
      }
      const statement: FakeStatement = {
        ...{ id: randomUUID(), organisationId: access.organisation.id, accountId },
        ...{ layoutId: account.statementProfileId, from, to, status: 'UPLOADED' },
        ...{ lineCount: null, newLineCount: null, closingBalance: null, findings: [] },
        ...{ uploadedBy: access.membership.userId, uploadedAt: new Date().toISOString() },
        ...{ rowVersion: 0, digest, content },
      };
      (access.state.statements ??= []).push(statement);
      audit(access, 'statement_import', statement.id, 'statement.import');
      return wire(statement);
    },
    201,
  );
}

const amountOf = (cell = '') => {
  const plain = cell.replaceAll(',', '');
  return /^\d+(\.\d{1,2})?$/.test(plain) ? Number(plain).toFixed(2) : null;
};

/** What the platform's two jobs do: reads the file, whole or not at all, then matches its lines. */
function work(access: AccessContext, statement: FakeStatement): void {
  const rows = (statement.content ?? '')
    .split(/\r?\n/)
    .map((text, index) => ({ lineNumber: index + 1, text }))
    .filter(({ lineNumber, text }) => lineNumber > HEADING + 1 && text.trim() !== '');
  const findings: FakeStatement['findings'] = [];
  const lines: FakeStatementLine[] = [];
  let balance: string | null = null;
  for (const { lineNumber, text } of rows.slice(0, -1)) {
    // A cell with a comma of its own is in quotes.
    const cells = [...text.matchAll(/("([^"]*)"|[^,]*)(,|$)/g)].map(
      ([, plain, quoted]) => quoted ?? plain ?? '',
    );
    const [booked = '', reference = '', details = '', credit = '', debit = ''] = cells;
    const day = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(booked);
    const bookedOn = day ? `${day[3] ?? ''}-${day[2] ?? ''}-${day[1] ?? ''}` : null;
    const amount = amountOf(credit || debit);
    if (bookedOn === null) findings.push({ line: lineNumber, code: 'DATE_INVALID' });
    else if (bookedOn < statement.from || bookedOn > statement.to) {
      findings.push({ line: lineNumber, code: 'OUTSIDE_PERIOD' });
    }
    if (amount === null) findings.push({ line: lineNumber, code: 'AMOUNT_INVALID' });
    if (bookedOn === null || amount === null) continue;
    balance = amountOf(cells[5]);
    const memberNumber = /[A-Z]{2}-\d{6}/.exec(details)?.[0] ?? null;
    lines.push({
      ...{ id: randomUUID(), statementId: statement.id, lineNumber, bookedOn, amount },
      ...{ direction: credit ? 'IN' : 'OUT', reference: reference || null },
      ...{ details: details || null, counterparty: null, memberNumber },
      // Money in is a receipt, the member's or in suspense; nothing explains money out.
      result: credit ? 'CREATED_RECEIPT' : 'UNMATCHED',
    });
  }
  delete statement.content;
  statement.rowVersion += 1;
  if (rows.length === 0) findings.push({ line: 0, code: 'FILE_UNREADABLE' });
  if (findings.length > 0) {
    statement.status = 'REFUSED';
    statement.findings = findings.slice(0, 100);
    return;
  }
  const earlier = new Set(
    statementsOf(access)
      .filter(({ accountId }) => accountId === statement.accountId)
      .flatMap(({ id }) => linesOf(access, id))
      .map(identityOf),
  );
  const fresh = lines.filter((line) => !earlier.has(identityOf(line)));
  (access.state.statementLines ??= []).push(...fresh);
  statement.lineCount = lines.length;
  statement.newLineCount = fresh.length;
  statement.closingBalance = balance;
  statement.status = fresh.some(({ result }) => result === 'UNMATCHED') ? 'PARSED' : 'MATCHED';
}

const identityOf = ({ bookedOn, direction, amount, reference }: FakeStatementLine) =>
  [bookedOn, direction, amount, reference].join('|');

async function match(context: RouteContext): Promise<void> {
  const body = objectBody(await readBody(context.req), []);
  const access = writer(context, IMPORT);
  sendIdempotent(context, body, () => {
    requirePermission(access, IMPORT);
    const statement = found(context, access);
    if (statement.status !== 'PARSED') {
      throw refuse(409, 'statement_not_waiting', 'No line of the statement waits.');
    }
    const lines = linesOf(access, statement.id);
    for (const line of lines) if (line.recordedSince) line.result = 'MATCHED';
    if (!lines.some(({ result }) => result === 'UNMATCHED')) statement.status = 'MATCHED';
    return wire(statement);
  });
}

function list(context: RouteContext): void {
  const access = reader(context);
  const status = oneOf(context, 'status', STATUSES);
  const accountId = context.query.get('settlement_account_id');
  const rows = statementsOf(access)
    .filter((one) => (status ?? one.status) === one.status)
    .filter((one) => (accountId ?? one.accountId) === one.accountId)
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
  sendJson(context.res, 200, pageOf(rows.map(wire), context.query));
}

export const statementRoutes: Route[] = [
  route('POST', UPLOAD, upload),
  route('GET', ALL, list),
  route('GET', ONE, (context) => {
    const access = reader(context);
    const statement = found(context, access);
    sendJson(context.res, 200, wire(statement));
    if (statement.status === 'UPLOADED') work(access, statement);
  }),
  route('GET', `${ONE}/lines`, (context) => {
    const access = reader(context);
    const result = oneOf(context, 'match_status', RESULTS);
    const rows = linesOf(access, found(context, access).id)
      .filter((line) => (result ?? line.result) === line.result)
      .sort((a, b) => a.lineNumber - b.lineNumber);
    sendJson(context.res, 200, pageOf(rows.map(lineWire), context.query));
  }),
  route('POST', `${ONE}/match`, match),
];
