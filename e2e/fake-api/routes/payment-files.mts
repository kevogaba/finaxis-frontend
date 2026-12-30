import { randomUUID } from 'node:crypto';
import { requireContext, requirePermission, requireTenantContext } from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakePaymentFile, FakePayout } from '../state.mts';
import { sendFile } from './members.mts';
import { payoutsOf } from './payouts.mts';
import { makerCheckerRequired } from './settings.mts';
import { audit, openDay, pathId, refuse, writer } from './tills.mts';

/**
 * Payouts paid together by one file (platform #572, V116, `PayoutBatchController`), checked
 * tenant-wide. Mirrors the platform's status codes and check order.
 *
 * Not modelled: the job that books each payout, which is done as soon as a file is approved (a
 * scenario seeds one that is still at work), and the ledger.
 */

const ALL = '/api/v1/payout-batches';
const ONE = `${ALL}/:payout_batch_id`;
const VIEW = 'payout.view';
const PREPARE = 'payout.prepare';
const APPROVE = 'payout.approve';
const STATUSES = ['PENDING', 'APPROVED', 'EXPORTED', 'SETTLED', 'REJECTED', 'WITHDRAWN'];
const MOST = 500;

const wire = (file: FakePaymentFile) => ({
  id: file.id,
  settlement_account_id: file.accountId,
  file_profile_id: file.layoutId,
  payout_count: file.count,
  total_amount: file.total,
  currency_code: 'KES',
  status: file.status,
  proposed_by: file.proposedBy,
  proposed_at: file.proposedAt,
  decided_by: file.decidedBy,
  decided_at: file.decidedAt,
  decision_reason: file.decisionReason,
  self_approved: file.selfApproved,
  exported_at: file.exportedAt,
  row_version: file.rowVersion,
});

const filesOf = ({ state, organisation }: AccessContext) =>
  (state.paymentFiles ??= []).filter(({ organisationId }) => organisationId === organisation.id);

function reader(context: RouteContext, permission: string): AccessContext {
  const access = requireContext(context);
  requireTenantContext(access);
  requirePermission(access, permission);
  return access;
}

function found(access: AccessContext, id: string): FakePaymentFile {
  const file = filesOf(access).find((one) => one.id === id);
  if (!file) throw problem(404, 'resource_not_found', 'Not found.');
  return file;
}

function list(context: RouteContext): void {
  const access = reader(context, VIEW);
  const status = context.query.get('status');
  if (status !== null && !STATUSES.includes(status)) {
    throw problem(400, 'invalid_parameter', 'Invalid filter.');
  }
  const rows = filesOf(access)
    .filter((file) => (status ?? file.status) === file.status)
    .sort((a, b) => b.proposedAt.localeCompare(a.proposedAt));
  sendJson(context.res, 200, pageOf(rows.map(wire), context.query));
}

const hasAccount = (access: AccessContext, { memberId, channel }: FakePayout) =>
  (access.state.payoutAccounts ?? []).some(
    (one) => one.memberId === memberId && one.channel === channel && one.status === 'APPROVED',
  );

/** The account a file is paid from, with the way it pays. */
function paying(access: AccessContext, id: string) {
  const account = (access.state.settlementAccounts ?? []).find((one) => one.id === id);
  if (!account) throw problem(404, 'resource_not_found', 'Not found.');
  if (account.status !== 'APPROVED') {
    throw refuse(409, 'settlement_account_not_approved', 'The settlement account is not in use.');
  }
  if (account.kind === 'CHEQUE_CLEARING') {
    throw refuse(422, 'payout_batch_account_invalid', 'Only a bank account or a float pays.');
  }
  if (account.payoutProfileId === null) {
    throw refuse(409, 'payout_profile_missing', 'The account has no payout file profile.');
  }
  return {
    layoutId: account.payoutProfileId,
    channel: account.kind === 'BANK' ? ('BANK' as const) : ('MOBILE_MONEY' as const),
  };
}

async function prepare(context: RouteContext): Promise<void> {
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['settlement_account_id', 'payout_ids']);
  const accountId = stringField(body, 'settlement_account_id', { required: true }) ?? '';
  const ids = body.payout_ids;
  if (ids !== null && ids !== undefined && (!Array.isArray(ids) || ids.length > MOST)) {
    throw problem(400, 'validation_failed', 'Request validation failed.');
  }
  const access = writer(context, PREPARE);
  sendIdempotent(
    context,
    raw,
    () => {
      requirePermission(access, PREPARE);
      const { layoutId, channel } = paying(access, accountId);
      const payable = payoutsOf(access)
        .filter((one) => one.status === 'PENDING' && one.batchId === null)
        .filter((one) => one.channel === channel && hasAccount(access, one))
        .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt));
      const chosen = Array.isArray(ids) ? payable.filter(({ id }) => ids.includes(id)) : payable;
      if (chosen.length === 0 || (Array.isArray(ids) && chosen.length !== ids.length)) {
        throw refuse(409, 'payout_not_payable', 'No payout can be paid from this account.');
      }
      const file: FakePaymentFile = {
        ...{ id: randomUUID(), organisationId: access.organisation.id, accountId, layoutId },
        ...{ count: chosen.length, status: 'PENDING', rowVersion: 0 },
        total: chosen.reduce((sum, { amount }) => sum + Number(amount), 0).toFixed(2),
        ...{ proposedBy: access.claims.userId, proposedAt: new Date().toISOString() },
        ...{ decidedBy: null, decidedAt: null, decisionReason: null, selfApproved: false },
        exportedAt: null,
      };
      (access.state.paymentFiles ??= []).push(file);
      for (const payout of chosen) payout.batchId = file.id;
      audit(access, 'PAYOUT_BATCH', file.id, 'payout_batch.propose');
      return wire(file);
    },
    201,
  );
}

type Change = (
  access: AccessContext,
  file: FakePaymentFile,
  payouts: FakePayout[],
  body: Record<string, unknown>,
) => Partial<FakePaymentFile>;

/** One act on one file: its permission, the status it needs, and what it changes. */
const act =
  (code: string, needs: FakePaymentFile['status'], fields: string[], change: Change) =>
  async (context: RouteContext): Promise<void> => {
    const id = pathId(context, 'payout_batch_id');
    const raw = await readBody(context.req);
    const body = objectBody(raw, fields);
    const access = writer(context, code);
    sendIdempotent(context, raw, () => {
      requirePermission(access, code);
      const file = found(access, id);
      if (file.status !== needs) {
        throw refuse(409, 'payout_batch_wrong_status', `The batch is ${file.status}.`);
      }
      const payouts = payoutsOf(access).filter(({ batchId }) => batchId === id);
      Object.assign(file, change(access, file, payouts, body), { rowVersion: file.rowVersion + 1 });
      audit(access, 'PAYOUT_BATCH', id, code);
      return { ...wire(file), decision_reason: null };
    });
  };

const decided = (access: AccessContext) => ({
  decidedBy: access.claims.userId,
  decidedAt: new Date().toISOString(),
});

/** Whether the caller decides their own file, which the setting may allow. */
function ownDecision(access: AccessContext, file: FakePaymentFile): boolean {
  const own = file.proposedBy === access.claims.userId;
  const key = 'require_maker_checker_for_payout_batches';
  if (own && makerCheckerRequired(access.state, access.organisation.id, key)) {
    throw refuse(403, 'payout_batch_self_decision', 'Whoever made it may not decide it.');
  }
  return own;
}

const approve: Change = (access, file, payouts) => {
  const selfApproved = ownDecision(access, file);
  openDay(access);
  paying(access, file.accountId);
  if (!payouts.every((payout) => hasAccount(access, payout))) {
    throw refuse(409, 'payout_account_missing', 'A member has no approved account.');
  }
  for (const payout of payouts) {
    Object.assign(payout, { status: 'ISSUED', accountId: file.accountId, ...decided(access) });
  }
  return { status: 'APPROVED', selfApproved, ...decided(access) };
};

const letGo = (payouts: FakePayout[]) => {
  for (const payout of payouts) payout.batchId = null;
};

const reject: Change = (access, file, payouts, body) => {
  const reason = (stringField(body, 'reason', { required: false }) ?? '').trim();
  if (reason === '') throw refuse(422, 'reason_required', 'A reason is required.');
  ownDecision(access, file);
  letGo(payouts);
  return { status: 'REJECTED', decisionReason: reason, ...decided(access) };
};

const withdraw: Change = (access, file, payouts) => {
  if (file.proposedBy !== access.claims.userId) {
    throw refuse(403, 'payout_batch_not_proposer', 'Only its proposer may withdraw it.');
  }
  letGo(payouts);
  return { status: 'WITHDRAWN', ...decided(access) };
};

const makeFile: Change = (_access, _file, payouts) => {
  if (payouts.some(({ status }) => status === 'APPROVED')) {
    throw refuse(409, 'payout_batch_not_issued', 'Some payouts are not posted yet.');
  }
  return { status: 'EXPORTED', exportedAt: new Date().toISOString() };
};

const settle: Change = (_access, _file, payouts) => {
  for (const payout of payouts) if (payout.status === 'ISSUED') payout.status = 'CONFIRMED';
  return { status: 'SETTLED' };
};

export const paymentFileRoutes: Route[] = [
  route('GET', ALL, list),
  route('POST', ALL, prepare),
  route('GET', ONE, (context) => {
    const id = pathId(context, 'payout_batch_id');
    sendJson(context.res, 200, wire(found(reader(context, VIEW), id)));
  }),
  route('GET', `${ONE}/file`, (context) => {
    const id = pathId(context, 'payout_batch_id');
    const access = reader(context, PREPARE);
    if (found(access, id).exportedAt === null) {
      throw refuse(409, 'payout_batch_wrong_status', 'The file is not made yet.');
    }
    audit(access, 'PAYOUT_BATCH', id, 'payout_batch.download');
    const lines = payoutsOf(access)
      .filter((one) => one.batchId === id)
      .map(({ number, amount }) => `${number},${amount}`);
    const content = Buffer.from(['Reference,Amount', ...lines, ''].join('\r\n')).toString('base64');
    sendFile(context, { contentType: 'application/octet-stream', content });
  }),
  route('POST', `${ONE}/approve`, act(APPROVE, 'PENDING', [], approve)),
  route('POST', `${ONE}/reject`, act(APPROVE, 'PENDING', ['reason'], reject)),
  route('POST', `${ONE}/withdraw`, act(PREPARE, 'PENDING', [], withdraw)),
  route('POST', `${ONE}/export`, act(PREPARE, 'APPROVED', [], makeFile)),
  route('POST', `${ONE}/settle`, act(PREPARE, 'EXPORTED', [], settle)),
];
