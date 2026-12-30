import { createHash, randomUUID } from 'node:crypto';
import { requireContext, requirePermission, requireTenantContext } from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, readRawBody, sendJson } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeCheckoffCycle, FakeRemittance, FakeRemittanceLine } from '../state.mts';
import { cyclesOf, scheduleOf } from './check-off.mts';
import { keepReceipt, receiptsOf } from './receipts.mts';
import { makerCheckerRequired } from './settings.mts';
import { audit, money, notValid, openDay, pathId, refuse, writer } from './tills.mts';

/**
 * What an employer says it deducted, joined to its payment (platform #581, V123,
 * `CheckoffRemittanceController`), checked tenant-wide. Mirrors the platform's status codes and
 * check order.
 *
 * The jobs that read a file and credit the members run after the answer there; here a file is read
 * once it was asked for while it is UPLOADED, with the seeded layout, and the members are credited
 * once it was asked for while it is APPROVED. Not modelled: the ledger, and the suspense item of a
 * payroll number nobody has.
 */

const ALL = '/api/v1/checkoff-remittances';
const ONE = `${ALL}/:checkoff_remittance_id`;
const VIEW = 'checkoff.view';
const PREPARE = 'checkoff.prepare';
const APPROVE = 'checkoff.approve';
const SWITCH = 'require_maker_checker_for_checkoff_shortfalls';
const UNFINISHED = ['UPLOADED', 'READ', 'PENDING', 'APPROVED'];
const VARIANCES = ['NONE', 'SHORT', 'EXCESS', 'STOPPED', 'LEFT_EMPLOYMENT', 'UNKNOWN'];
const MAX_BYTES = 10 * 1024 * 1024;

const remittancesOf = ({ state, organisation }: AccessContext) =>
  (state.remittances ??= []).filter(({ organisationId }) => organisationId === organisation.id);
const linesOf = ({ state }: AccessContext, remittanceId: string) =>
  (state.remittanceLines ??= []).filter((line) => line.remittanceId === remittanceId);
const total = (amounts: readonly string[]) =>
  amounts.reduce((sum, amount) => sum + Number(amount), 0);
const paid = ({ amount, unpaid }: FakeRemittanceLine) => Number(amount) - Number(unpaid);

const wire = (access: AccessContext, file: FakeRemittance) => {
  const unpaid = linesOf(access, file.id).filter((line) => Number(line.unpaid) > 0);
  return {
    id: file.id,
    checkoff_cycle_id: file.cycleId,
    file_profile_id: file.layoutId,
    status: file.status,
    currency_code: 'KES',
    findings: file.findings,
    line_count: file.lineCount,
    file_amount: file.amount && money(file.amount),
    receipt_id: file.receiptId,
    unpaid_count: unpaid.length,
    unpaid_amount: money(String(total(unpaid.map((line) => line.unpaid)))),
    proposed_by: file.submittedBy,
    proposed_at: file.submittedAt,
    decided_by: file.decidedBy,
    decided_at: file.decidedAt,
    decision_reason: file.reason,
    self_approved: file.decidedBy !== null && file.decidedBy === file.submittedBy,
    credited_at: file.creditedAt,
    uploaded_by: file.uploadedBy,
    uploaded_at: file.uploadedAt,
    row_version: file.rowVersion,
  };
};

const lineWire = (line: FakeRemittanceLine) => ({
  id: line.id,
  line_number: line.lineNumber,
  member_id: line.memberId,
  payroll_number: line.memberId === null ? line.payrollNumber : null,
  amount: money(line.amount),
  expected_amount: money(line.expected),
  unpaid_amount: money(line.unpaid),
  variance: line.variance,
  receipt_id: line.receiptId,
});

function reader(context: RouteContext): AccessContext {
  const access = requireContext(context);
  requireTenantContext(access);
  requirePermission(access, VIEW);
  return access;
}

function found(context: RouteContext, access: AccessContext): FakeRemittance {
  const id = pathId(context, 'checkoff_remittance_id');
  const file = remittancesOf(access).find((one) => one.id === id);
  if (!file) throw problem(404, 'resource_not_found', 'Not found.');
  return file;
}

function cycleOf(access: AccessContext, { cycleId }: FakeRemittance): FakeCheckoffCycle {
  const cycle = cyclesOf(access).find(({ id }) => id === cycleId);
  if (!cycle) throw new Error('A file belongs to a month.');
  return cycle;
}

/** What the platform's job does with a file: every person of it, and who was asked for and isn't. */
function read(access: AccessContext, file: FakeRemittance): void {
  const asked = new Map<string, { memberId: string; amount: number }>();
  const left = new Map<string, string>();
  for (const line of scheduleOf(access, file.cycleId)) {
    if (line.payrollNumber === null) continue;
    if (line.exclusion === null) {
      const before = asked.get(line.payrollNumber)?.amount ?? 0;
      const amount = before + Number(line.amount);
      asked.set(line.payrollNumber, { memberId: line.memberId, amount });
    } else left.set(line.payrollNumber, line.memberId);
  }
  const lines: FakeRemittanceLine[] = [];
  const findings: FakeRemittance['findings'] = [];
  const add = (over: Omit<FakeRemittanceLine, 'id' | 'remittanceId' | 'unpaid' | 'receiptId'>) =>
    lines.push({
      ...{ id: randomUUID(), remittanceId: file.id, unpaid: '0', receiptId: null },
      ...over,
    });
  for (const [index, text] of file.content.split(/\r?\n/).entries()) {
    if (index === 0 || text.trim() === '') continue;
    const [payrollNumber = '', amount = ''] = text.split(',').map((part) => part.trim());
    const lineNumber = index + 1;
    if (payrollNumber === '') findings.push({ line: lineNumber, code: 'PAYROLL_NUMBER_INVALID' });
    else if (!/^\d+(\.\d+)?$/.test(amount)) {
      findings.push({ line: lineNumber, code: 'AMOUNT_INVALID' });
    } else {
      const known = asked.get(payrollNumber);
      asked.delete(payrollNumber);
      const memberId = known?.memberId ?? left.get(payrollNumber) ?? null;
      const expected = known?.amount ?? 0;
      const difference = Number(amount) - expected;
      const variance =
        memberId === null
          ? 'UNKNOWN'
          : difference === 0
            ? 'NONE'
            : difference < 0
              ? 'SHORT'
              : 'EXCESS';
      add({ lineNumber, memberId, payrollNumber, amount, expected: String(expected), variance });
    }
  }
  if (findings.length === 0 && total(lines.map(({ amount }) => amount)) === 0) {
    findings.push({ line: 0, code: 'NOTHING_DEDUCTED' });
  }
  file.rowVersion += 1;
  if (findings.length > 0) {
    Object.assign(file, { status: 'REFUSED', findings, content: '' });
    return;
  }
  file.status = 'READ';
  file.lineCount = lines.length;
  file.amount = String(total(lines.map(({ amount }) => amount)));
  for (const [payrollNumber, { memberId, amount }] of asked) {
    const expected = String(amount);
    add({
      ...{ lineNumber: null, memberId, payrollNumber, amount: '0', expected },
      variance: 'STOPPED',
    });
  }
  (access.state.remittanceLines ??= []).push(...lines);
}

/** What the platform's job does once a file is approved: one receipt for each person who paid. */
function credit(access: AccessContext, file: FakeRemittance): void {
  const today = openDay(access);
  const payment = receiptsOf(access).find(({ id }) => id === file.receiptId);
  for (const line of linesOf(access, file.id)) {
    if (line.receiptId !== null || paid(line) <= 0) continue;
    const { memberId } = line;
    const amount = String(paid(line));
    const branchId = payment?.branchId ?? '';
    line.receiptId = keepReceipt(access, {
      ...{ channel: 'CHECK_OFF', branchId, accountId: null, sessionId: null, memberId },
      ...{ employerId: cycleOf(access, file).employerId, amount, byPolicy: true, payer: null },
      ...{ status: memberId === null ? 'IN_SUSPENSE' : 'ALLOCATED', reference: line.id },
      ...{ businessDate: today, valueDate: today, recordedAt: new Date().toISOString() },
      parts:
        memberId === null
          ? []
          : [{ id: randomUUID(), type: 'HELD', reference: memberId, branchId, amount }],
    }).id;
  }
  file.status = 'CREDITED';
  file.creditedAt = new Date().toISOString();
  file.rowVersion += 1;
  cycleOf(access, file).status = 'RECONCILED';
}

async function upload(context: RouteContext): Promise<void> {
  const access = writer(context, PREPARE);
  if (context.req.headers['content-type'] !== 'application/octet-stream') {
    throw problem(415, 'unsupported_media_type', 'Not supported.');
  }
  const content = await readRawBody(context.req);
  if (content.length > MAX_BYTES) throw problem(413, 'request_body_too_large', 'Too large.');
  const cycleId = context.query.get('checkoff_cycle_id');
  const layoutId = context.query.get('file_profile_id');
  if (cycleId === null || layoutId === null) {
    throw problem(400, 'invalid_parameter', 'A month and a layout.');
  }
  const digest = createHash('sha256').update(content).digest('hex');
  sendIdempotent(
    context,
    { cycleId, layoutId, digest },
    () => {
      requirePermission(access, PREPARE);
      const cycle = cyclesOf(access).find(({ id }) => id === cycleId);
      if (!cycle) throw problem(404, 'resource_not_found', 'Not found.');
      const layout = (access.state.fileProfiles ?? []).find(({ id }) => id === layoutId);
      if (layout?.kind !== 'CHECKOFF_REMITTANCE' || layout.status !== 'ACTIVE') {
        throw refuse(422, 'file_profile_not_usable', 'No active layout of this kind has this id.');
      }
      if (!['SCHEDULED', 'REMITTED', 'RECONCILED'].includes(cycle.status)) {
        throw refuse(409, 'checkoff_wrong_status', `The cycle is ${cycle.status}.`);
      }
      const files = remittancesOf(access).filter((one) => one.cycleId === cycleId);
      if (files.some(({ status }) => UNFINISHED.includes(status))) {
        throw refuse(409, 'checkoff_remittance_waiting', 'Another file is not finished.');
      }
      if (files.some((one) => one.digest === digest && one.status === 'CREDITED')) {
        throw refuse(409, 'checkoff_remittance_duplicate', 'This file was already imported.');
      }
      if (content.length === 0) throw problem(422, 'document_store.empty', 'The file is empty.');
      const text = content.toString('utf8');
      if (text.includes('\0')) {
        throw problem(422, 'document_store.content_mismatch', 'The file is not text.');
      }
      const file: FakeRemittance = {
        ...{ id: randomUUID(), organisationId: access.organisation.id, cycleId, layoutId },
        ...{ status: 'UPLOADED', findings: [], lineCount: null, amount: null, receiptId: null },
        ...{ submittedBy: null, submittedAt: null, decidedBy: null, decidedAt: null, reason: null },
        ...{ creditedAt: null, uploadedBy: access.membership.userId, rowVersion: 0 },
        ...{ uploadedAt: new Date().toISOString(), digest, content: text },
      };
      (access.state.remittances ??= []).push(file);
      audit(access, 'checkoff_remittance', file.id, 'checkoff.remit');
      return wire(access, file);
    },
    201,
  );
}

const wrongStatus = ({ status }: FakeRemittance) =>
  refuse(409, 'checkoff_remittance_wrong_status', `The remittance is ${status}.`);

interface Unpaid {
  line_id?: string;
  payroll_number?: string;
  amount?: string;
}
const isUnpaid = (value: unknown): value is Unpaid =>
  typeof value === 'object' && value !== null && ('line_id' in value || 'payroll_number' in value);
const listOf = (value: unknown): unknown[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw notValid();
  return value;
};

/** Marks who stays unpaid; a refusal names the entry, never what it says. */
function mark(lines: FakeRemittanceLine[], unpaid: Unpaid[], variances: string[]): void {
  const chosen = new Map<FakeRemittanceLine, string>();
  for (const line of lines) {
    if (variances.includes(line.variance) && Number(line.amount) > 0) chosen.set(line, line.amount);
  }
  for (const [index, { line_id: id, payroll_number: number, amount }] of unpaid.entries()) {
    const wanted = number?.replaceAll(' ', '').toUpperCase();
    const line = lines.find((one) =>
      id === undefined ? one.payrollNumber === wanted : one.id === id,
    );
    const given = amount ?? line?.amount ?? '0';
    if (!line || chosen.has(line) || Number(given) <= 0 || Number(given) > Number(line.amount)) {
      const field = `unpaid[${String(index)}]`;
      throw problem(422, 'payments.checkoff_unpaid_invalid', 'Not valid.', [
        { field, code: 'payments.checkoff_unpaid_invalid', message: 'Not valid.' },
      ]);
    }
    chosen.set(line, given);
  }
  for (const line of lines) line.unpaid = chosen.get(line) ?? '0';
}

async function submit(context: RouteContext): Promise<void> {
  const body = objectBody(await readBody(context.req), [
    ...['receipt_id', 'unpaid', 'unpaid_variances'],
  ]);
  const access = writer(context, PREPARE);
  const receiptId = body.receipt_id;
  const unpaid = listOf(body.unpaid);
  const variances = listOf(body.unpaid_variances);
  if (typeof receiptId !== 'string' || !unpaid.every(isUnpaid)) throw notValid();
  if (!variances.every((value) => typeof value === 'string' && VARIANCES.includes(value))) {
    throw notValid();
  }
  sendIdempotent(context, body, () => {
    requirePermission(access, PREPARE);
    const file = found(context, access);
    openDay(access);
    if (file.status !== 'READ') throw wrongStatus(file);
    const cycle = cycleOf(access, file);
    const receipt = receiptsOf(access).find(({ id }) => id === receiptId);
    if (receipt?.status !== 'SPLIT' || receipt.employerId !== cycle.employerId) {
      throw refuse(422, 'checkoff_receipt_invalid', 'Not a payment of this employer.');
    }
    const used = remittancesOf(access).some(
      (one) =>
        one.receiptId === receiptId && ['PENDING', 'APPROVED', 'CREDITED'].includes(one.status),
    );
    if (used) throw refuse(409, 'checkoff_receipt_used', 'The payment explains another file.');
    const lines = linesOf(access, file.id);
    mark(lines, unpaid, variances.map(String));
    const short = total(lines.map((line) => line.unpaid));
    if (Number(file.amount) - short !== Number(receipt.amount)) {
      for (const line of lines) line.unpaid = '0';
      throw refuse(422, 'checkoff_total_mismatch', 'The totals differ.');
    }
    Object.assign(file, {
      ...{ status: short === 0 ? 'APPROVED' : 'PENDING', receiptId },
      ...{ submittedBy: access.membership.userId, submittedAt: new Date().toISOString() },
      rowVersion: file.rowVersion + 1,
    });
    if (short === 0) cycle.status = 'REMITTED';
    audit(access, 'checkoff_remittance', file.id, 'checkoff.submit_remittance');
    return wire(access, file);
  });
}

function decision(act: 'approve' | 'reject' | 'withdraw' | 'credit') {
  const code = act === 'approve' || act === 'reject' ? APPROVE : PREPARE;
  return async (context: RouteContext): Promise<void> => {
    const body = objectBody(await readBody(context.req), act === 'reject' ? ['reason'] : []);
    const access = writer(context, code);
    if (act === 'reject' && (typeof body.reason !== 'string' || body.reason.trim() === '')) {
      throw notValid();
    }
    sendIdempotent(context, body, () => {
      requirePermission(access, code);
      const file = found(context, access);
      const own = file.submittedBy === access.membership.userId;
      const now = new Date().toISOString();
      const decided = { decidedBy: access.membership.userId, decidedAt: now };
      if (act === 'credit') {
        if (file.status !== 'APPROVED') throw wrongStatus(file);
      } else if (act === 'withdraw') {
        if (file.status !== 'READ' && file.status !== 'PENDING') throw wrongStatus(file);
        if (file.status === 'PENDING' && !own) {
          throw refuse(403, 'checkoff_remittance_not_proposer', 'Another person submitted it.');
        }
        Object.assign(file, { status: 'WITHDRAWN', ...decided });
      } else {
        if (file.status !== 'PENDING') throw wrongStatus(file);
        const checked = makerCheckerRequired(access.state, access.organisation.id, SWITCH);
        if (own && (act === 'reject' || checked)) {
          throw refuse(403, 'checkoff_remittance_self_decision', 'You submitted it.');
        }
        if (act === 'approve') {
          openDay(access);
          Object.assign(file, { status: 'APPROVED', ...decided });
          cycleOf(access, file).status = 'REMITTED';
        } else Object.assign(file, { status: 'REJECTED', reason: body.reason, ...decided });
      }
      file.rowVersion += 1;
      audit(access, 'checkoff_remittance', file.id, `checkoff.${act}_remittance`);
      return wire(access, file);
    });
  };
}

export const checkOffRemittanceRoutes: Route[] = [
  route('POST', ALL, upload),
  route('GET', ALL, (context) => {
    const access = reader(context);
    const cycleId = context.query.get('checkoff_cycle_id');
    const rows = remittancesOf(access)
      .filter((one) => (cycleId ?? one.cycleId) === one.cycleId)
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
    sendJson(
      context.res,
      200,
      pageOf(
        rows.map((one) => wire(access, one)),
        context.query,
      ),
    );
  }),
  route('GET', ONE, (context) => {
    const access = reader(context);
    const file = found(context, access);
    sendJson(context.res, 200, wire(access, file));
    if (file.status === 'UPLOADED') read(access, file);
    else if (file.status === 'APPROVED') credit(access, file);
  }),
  route('GET', `${ONE}/lines`, (context) => {
    const access = reader(context);
    const variance = context.query.get('variance');
    if (variance !== null && !VARIANCES.includes(variance)) {
      throw problem(400, 'invalid_parameter', 'Invalid variance.');
    }
    const unpaid = context.query.get('unpaid') === 'true';
    const rows = linesOf(access, found(context, access).id).filter(
      (line) =>
        (variance ?? line.variance) === line.variance && (!unpaid || Number(line.unpaid) > 0),
    );
    sendJson(context.res, 200, pageOf(rows.map(lineWire), context.query));
  }),
  route('GET', `${ONE}/summary`, (context) => {
    const access = reader(context);
    const lines = linesOf(access, found(context, access).id);
    const sum = (some: FakeRemittanceLine[], of: 'expected' | 'amount' | 'unpaid') =>
      money(String(total(some.map((line) => line[of]))));
    sendJson(context.res, 200, {
      totals: VARIANCES.flatMap((variance) => {
        const some = lines.filter((line) => line.variance === variance);
        if (some.length === 0) return [];
        return {
          ...{ variance, people: some.length, expected_amount: sum(some, 'expected') },
          ...{ amount: sum(some, 'amount'), unpaid_amount: sum(some, 'unpaid') },
        };
      }),
      to_credit_count: lines.filter((line) => paid(line) > 0).length,
      credited_count: lines.filter(({ receiptId }) => receiptId !== null).length,
    });
  }),
  route('POST', `${ONE}/submit`, submit),
  route('POST', `${ONE}/approve`, decision('approve')),
  route('POST', `${ONE}/reject`, decision('reject')),
  route('POST', `${ONE}/withdraw`, decision('withdraw')),
  route('POST', `${ONE}/credit`, decision('credit')),
];
