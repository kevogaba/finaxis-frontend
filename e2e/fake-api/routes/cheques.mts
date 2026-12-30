import { randomUUID } from 'node:crypto';
import {
  branchVisibility,
  canSee,
  mutationVisibility,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField, UUID } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeCheque, FakeReceipt } from '../state.mts';
import { wireOf } from './fiscal-calendar.mts';
import { isoOfWire } from './members.mts';
import { payoutReader, payoutsOf } from './payouts.mts';
import { amountOf, keepReceipt, paid, payingMember } from './receipts.mts';
import { receiptReader, receiptsOf } from './receipts.mts';
import { AMOUNT, audit, money, notValid, openDay, pathId, refuse } from './tills.mts';
import { unseen, writer } from './tills.mts';

/**
 * The cheques members pay with, and those the institution writes to pay them (platform #580:
 * `ChequeController`, and `PayoutController`'s cheque). Mirrors the platform's status codes and
 * check order.
 *
 * Not modelled: the ledger, so whoever wrote a cheque stands for who posted its journal.
 */

const PATH = '/api/v1/cheques';
const RECORD = 'receipt.record';
const PREPARE = 'payout.prepare';
const APPROVE = 'payout.approve';
const BOUNCE = 'receipt.approve_reversal';
const REASONS = [
  ...['INSUFFICIENT_FUNDS', 'ACCOUNT_CLOSED', 'PAYMENT_STOPPED', 'NOT_IN_ORDER'],
  ...['RECORDED_IN_ERROR', 'OTHER'],
];
const FEE = '500';

const chequesOf = ({ state, organisation }: AccessContext) =>
  (state.cheques ??= []).filter(({ organisationId }) => organisationId === organisation.id);

/** The receipt of a member's cheque; the institution's own has none. */
const receiptOf = (access: AccessContext, cheque: FakeCheque) =>
  receiptsOf(access).find(({ id }) => id === cheque.receiptId);

/** What a cheque of the institution pays. */
const payoutOf = (access: AccessContext, cheque: FakeCheque) =>
  payoutsOf(access).find(({ id }) => id === cheque.payoutId);

const branchOf = (access: AccessContext, cheque: FakeCheque) =>
  (receiptOf(access, cheque) ?? payoutOf(access, cheque))?.branchId ?? '';

function chequeWire(access: AccessContext, cheque: FakeCheque) {
  const receipt = receiptOf(access, cheque);
  const payout = payoutOf(access, cheque);
  const subject = receipt ?? payout;
  return {
    id: cheque.id,
    direction: cheque.direction,
    status: cheque.status,
    receipt_id: cheque.receiptId,
    payout_id: cheque.payoutId,
    number: subject?.number ?? '',
    member_id: subject?.memberId ?? null,
    branch_id: branchOf(access, cheque),
    amount: money(subject?.amount ?? '0'),
    currency_code: 'KES',
    settlement_account_id: cheque.accountId,
    cheque_number: cheque.chequeNumber,
    bank_code: cheque.bankCode,
    cheque_date: wireOf(cheque.chequeDate),
    settled_on: cheque.settledOn && wireOf(cheque.settledOn),
    settled_journal_id: cheque.settledOn && cheque.id,
    bounce_reason: cheque.bounceReason,
    bounce_fee: cheque.bounceFee && money(cheque.bounceFee),
    bounce_fee_paid: cheque.bounceFeePaid && money(cheque.bounceFeePaid),
    recorded_by: receipt?.recordedBy ?? cheque.writtenBy ?? null,
    recorded_at: receipt?.recordedAt ?? cheque.writtenAt ?? '2026-09-04T10:00:00Z',
    row_version: 0,
  };
}

const details = (access: AccessContext, cheque: FakeCheque) => ({
  cheque: chequeWire(access, cheque),
  drawer: cheque.drawer,
});

function list(context: RouteContext): void {
  const written = context.query.get('direction') === 'OUT';
  const { access, visibility } = (written ? payoutReader : receiptReader)(context);
  const { query } = context;
  const branchId = query.get('branch_id');
  if (branchId !== null && !canSee(visibility, branchId)) throw unseen(visibility);
  const is = (name: string, value: string | null) => {
    const wanted = query.get(name);
    return wanted === null || wanted === value;
  };
  const rows = chequesOf(access)
    .map((cheque) => chequeWire(access, cheque))
    .filter(
      (cheque) =>
        canSee(visibility, cheque.branch_id) &&
        is('branch_id', cheque.branch_id) &&
        is('direction', cheque.direction) &&
        is('status', cheque.status) &&
        is('member_id', cheque.member_id) &&
        is('settlement_account_id', cheque.settlement_account_id),
    )
    .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at));
  sendJson(context.res, 200, pageOf(rows, query));
}

function detail(context: RouteContext): void {
  const id = pathId(context, 'cheque_id');
  const access = requireContext(context);
  requireTenantContext(access);
  const cheque = chequesOf(access).find((candidate) => candidate.id === id);
  const visibility = branchVisibility(
    access,
    cheque?.direction === 'OUT' ? 'payout.view' : 'receipt.view',
  );
  if (!cheque || !canSee(visibility, branchOf(access, cheque))) throw unseen(visibility);
  sendJson(context.res, 200, details(access, cheque));
}

const plain = (raw: string) => raw.replace(/\s/g, '').toUpperCase();

/** Records a member's cheque; the same one again answers what is there, unless it bounced. */
async function record(context: RouteContext): Promise<void> {
  const raw = await readBody(context.req);
  const body = objectBody(raw, [
    ...['clearing_account_id', 'bank_account_id', 'member_id', 'amount', 'cheque_number'],
    ...['bank_code', 'cheque_date', 'drawer'],
  ]);
  const text = (name: string) => stringField(body, name, { required: true }) ?? '';
  const [clearingId, bankId, memberId] = [
    text('clearing_account_id'),
    text('bank_account_id'),
    text('member_id'),
  ];
  const amount = text('amount');
  const [chequeNumber, bankCode] = [plain(text('cheque_number')), plain(text('bank_code'))];
  const dated = text('cheque_date');
  const drawer = stringField(body, 'drawer', { required: false });
  if (![clearingId, bankId, memberId].every((id) => UUID.test(id)) || !AMOUNT.test(amount)) {
    throw notValid();
  }
  if (!/^\d{2}-\d{2}-\d{4}$/.test(dated)) throw notValid();
  const access = writer(context, RECORD);
  sendIdempotent(
    context,
    raw,
    () => {
      const visibility = mutationVisibility(access, RECORD);
      const account = (id: string, kind: string) => {
        const one = access.state.settlementAccounts?.find((candidate) => candidate.id === id);
        if (!one || !canSee(visibility, one.branchId)) throw unseen(visibility);
        if (one.kind !== kind) {
          throw refuse(422, 'cheque_account_invalid', 'Not an account for cheques.');
        }
        if (one.status !== 'APPROVED') {
          throw refuse(409, 'settlement_account_not_approved', 'The account is not in use.');
        }
        return one;
      };
      const clearing = account(clearingId, 'CHEQUE_CLEARING');
      if (account(bankId, 'BANK').branchId !== clearing.branchId) {
        throw refuse(422, 'cheque_account_invalid', 'The accounts are of two branches.');
      }
      if (![chequeNumber, bankCode].every((code) => /^[0-9A-Z]{1,20}$/.test(code))) {
        throw refuse(422, 'cheque_number_invalid', 'Letters and digits, at most 20.');
      }
      const today = openDay(access);
      const chequeDate = isoOfWire(dated);
      if (chequeDate > today) {
        throw refuse(422, 'cheque_date_invalid', 'The cheque is dated after today.');
      }
      const member = payingMember(access, memberId);
      const reference = `CHEQUE:${bankCode}:${chequeNumber}:${memberId}`;
      const before = receiptsOf(access).find((one) => one.reference === reference);
      if (before) {
        const same = chequesOf(access).find(({ receiptId }) => receiptId === before.id);
        if (!same || same.status === 'BOUNCED' || Number(before.amount) !== Number(amount)) {
          throw refuse(409, 'receipt_reference_conflict', 'The cheque was recorded before.');
        }
        return chequeWire(access, same);
      }
      amountOf(amount);
      const receipt = keepReceipt(access, {
        ...{ channel: 'CHEQUE', branchId: clearing.branchId, accountId: clearingId },
        ...{ sessionId: null, memberId: member.id, employerId: null, amount, payer: null },
        ...{ businessDate: today, valueDate: today, reference, status: 'UNCLEARED' },
        ...{ byPolicy: true, parts: [], recordedAt: new Date().toISOString() },
      });
      const cheque: FakeCheque = {
        ...{ id: randomUUID(), organisationId: access.organisation.id, direction: 'IN' },
        ...{ status: 'RECEIVED', receiptId: receipt.id, payoutId: null, accountId: bankId },
        ...{ chequeNumber, bankCode, chequeDate, drawer, settledOn: null },
        ...{ bounceReason: null, bounceFee: null, bounceFeePaid: null },
      };
      (access.state.cheques ??= []).push(cheque);
      return chequeWire(access, cheque);
    },
    201,
  );
}

/** Says what the bank did with a cheque that has not cleared. */
async function settle(
  context: RouteContext,
  permission: string,
  fields: string[],
  change: (
    access: AccessContext,
    cheque: FakeCheque,
    receipt: FakeReceipt,
    body: Record<string, unknown>,
  ) => void,
): Promise<void> {
  const id = pathId(context, 'cheque_id');
  const raw = await readBody(context.req);
  const body = objectBody(raw, fields);
  const access = writer(context, permission);
  sendIdempotent(context, raw, () => {
    const visibility = branchVisibility(access, permission);
    const cheque = chequesOf(access).find((candidate) => candidate.id === id);
    const receipt = cheque && receiptOf(access, cheque);
    if (!cheque || !receipt || !canSee(visibility, receipt.branchId)) throw unseen(visibility);
    if (cheque.status !== 'RECEIVED') {
      throw refuse(409, 'cheque_state_invalid', 'The cheque is settled.');
    }
    const today = openDay(access);
    change(access, cheque, receipt, body);
    cheque.settledOn = today;
    audit(access, 'CHEQUE', id, `cheque.${cheque.status.toLowerCase()}`);
    return chequeWire(access, cheque);
  });
}

const clear = (context: RouteContext) =>
  settle(context, RECORD, [], (access, cheque, receipt) => {
    const member = payingMember(access, receipt.memberId ?? '');
    Object.assign(receipt, {
      ...paid(access, member, receipt.branchId, Number(receipt.amount), null),
      status: 'ALLOCATED',
    });
    cheque.status = 'CLEARED';
  });

const bounce = (context: RouteContext) =>
  settle(context, BOUNCE, ['reason'], (access, cheque, receipt, body) => {
    const reason = stringField(body, 'reason', { required: true }) ?? '';
    if (!REASONS.includes(reason)) throw notValid();
    if (receipt.recordedBy === access.claims.userId) {
      throw refuse(403, 'journal_self_reversal', 'Somebody else says that it bounced.');
    }
    receipt.status = 'BOUNCED';
    Object.assign(cheque, { status: 'BOUNCED', bounceReason: reason });
    if (reason !== 'RECORDED_IN_ERROR') {
      Object.assign(cheque, { bounceFee: FEE, bounceFeePaid: '0' });
    }
  });

/** Records the cheque written for an approved payout, whose money leaves the account at once. */
async function write(context: RouteContext): Promise<void> {
  const id = pathId(context, 'payout_id');
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['settlement_account_id', 'cheque_number']);
  const accountId = stringField(body, 'settlement_account_id', { required: true }) ?? '';
  const chequeNumber = plain(stringField(body, 'cheque_number', { required: true }) ?? '');
  if (!UUID.test(accountId)) throw notValid();
  const access = writer(context, PREPARE);
  sendIdempotent(
    context,
    raw,
    () => {
      if (!/^[0-9A-Z]{1,20}$/.test(chequeNumber)) {
        throw refuse(422, 'cheque_number_invalid', 'Letters and digits, at most 20.');
      }
      const visibility = mutationVisibility(access, PREPARE);
      const payout = payoutsOf(access).find((one) => one.id === id);
      const account = access.state.settlementAccounts?.find((one) => one.id === accountId);
      if (!payout || !canSee(visibility, payout.branchId)) throw unseen(visibility);
      if (!account || !canSee(visibility, account.branchId)) throw unseen(visibility);
      if (account.kind !== 'BANK') {
        throw refuse(422, 'cheque_account_invalid', 'Not a bank account of this currency.');
      }
      if (account.status !== 'APPROVED') {
        throw refuse(409, 'settlement_account_not_approved', 'The account is not in use.');
      }
      if (payout.channel !== 'CHEQUE' || payout.status !== 'APPROVED') {
        throw refuse(409, 'payout_wrong_status', 'Only an approved cheque payout.');
      }
      const today = openDay(access);
      if (payout.branchId !== account.branchId) {
        requirePermission(access, 'journal.post_inter_branch');
      }
      const used = chequesOf(access).some(
        (one) =>
          one.direction === 'OUT' &&
          one.accountId === accountId &&
          one.chequeNumber === chequeNumber,
      );
      if (used) throw refuse(409, 'cheque_number_already_used', 'It was used before.');
      const cheque: FakeCheque = {
        ...{ id: randomUUID(), organisationId: access.organisation.id, direction: 'OUT' },
        ...{ status: 'ISSUED', receiptId: null, payoutId: id, accountId, chequeNumber },
        ...{ bankCode: null, chequeDate: today, drawer: null, settledOn: null },
        ...{ bounceReason: null, bounceFee: null, bounceFeePaid: null },
        ...{ writtenBy: access.claims.userId, writtenAt: new Date().toISOString() },
      };
      (access.state.cheques ??= []).push(cheque);
      Object.assign(payout, { status: 'ISSUED', accountId, rowVersion: payout.rowVersion + 1 });
      audit(access, 'CHEQUE', cheque.id, 'cheque.draw');
      return chequeWire(access, cheque);
    },
    201,
  );
}

/** Says what became of a cheque the institution wrote. */
const became =
  (permission: string, change: (access: AccessContext, cheque: FakeCheque) => void) =>
  async (context: RouteContext): Promise<void> => {
    const id = pathId(context, 'cheque_id');
    const raw = await readBody(context.req);
    objectBody(raw, []);
    const access = writer(context, permission);
    sendIdempotent(context, raw, () => {
      const visibility = mutationVisibility(access, permission);
      const cheque = chequesOf(access).find((candidate) => candidate.id === id);
      if (!cheque || !canSee(visibility, branchOf(access, cheque))) throw unseen(visibility);
      if (cheque.status !== 'ISSUED') {
        throw refuse(409, 'cheque_state_invalid', 'The cheque is settled.');
      }
      const today = openDay(access);
      change(access, cheque);
      cheque.settledOn = today;
      audit(access, 'CHEQUE', id, `cheque.${cheque.status.toLowerCase()}`);
      return chequeWire(access, cheque);
    });
  };

const present = became(PREPARE, (access, cheque) => {
  cheque.status = 'PRESENTED';
  Object.assign(payoutOf(access, cheque) ?? {}, {
    ...{ status: 'CONFIRMED', externalReference: cheque.chequeNumber },
  });
});

const cancel = became(APPROVE, (access, cheque) => {
  requirePermission(access, 'journal.reverse');
  if (cheque.writtenBy === access.claims.userId) {
    throw problem(403, 'accounting.journal_self_reversal', 'Whoever posted it never reverses it.');
  }
  cheque.status = 'CANCELLED';
  Object.assign(payoutOf(access, cheque) ?? {}, { status: 'FAILED', failureCode: 'NOT_SENT' });
});

export const chequeRoutes: Route[] = [
  route('GET', PATH, list),
  route('POST', PATH, record),
  route('GET', `${PATH}/:cheque_id`, detail),
  route('POST', `${PATH}/:cheque_id/clear`, clear),
  route('POST', `${PATH}/:cheque_id/bounce`, bounce),
  route('POST', `${PATH}/:cheque_id/present`, present),
  route('POST', `${PATH}/:cheque_id/cancel`, cancel),
  route('POST', '/api/v1/payouts/:payout_id/cheque', write),
];
