import { randomUUID } from 'node:crypto';
import { branchVisibility, canSee, mutationVisibility } from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, readBody, sendJson, stringField, UUID } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeCheque, FakeReceipt } from '../state.mts';
import { wireOf } from './fiscal-calendar.mts';
import { isoOfWire } from './members.mts';
import { amountOf, keepReceipt, paid, payingMember } from './receipts.mts';
import { receiptReader, receiptsOf } from './receipts.mts';
import { AMOUNT, audit, money, notValid, openDay, pathId, refuse } from './tills.mts';
import { unseen, writer } from './tills.mts';

/**
 * The cheques members pay with: recorded, cleared and bounced (platform #580: `ChequeController`).
 * Mirrors the platform's status codes and check order.
 *
 * Not modelled: the institution's own cheques beyond reading one, and the ledger.
 */

const PATH = '/api/v1/cheques';
const RECORD = 'receipt.record';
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

const branchOf = (access: AccessContext, cheque: FakeCheque) =>
  receiptOf(access, cheque)?.branchId ??
  access.state.settlementAccounts?.find(({ id }) => id === cheque.accountId)?.branchId ??
  '';

function chequeWire(access: AccessContext, cheque: FakeCheque) {
  const receipt = receiptOf(access, cheque);
  return {
    id: cheque.id,
    direction: cheque.direction,
    status: cheque.status,
    receipt_id: cheque.receiptId,
    payout_id: cheque.payoutId,
    number: receipt?.number ?? 'P00000001',
    member_id: receipt?.memberId ?? null,
    branch_id: branchOf(access, cheque),
    amount: money(receipt?.amount ?? '1000'),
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
    recorded_by: receipt?.recordedBy ?? null,
    recorded_at: receipt?.recordedAt ?? '2026-09-04T10:00:00Z',
    row_version: 0,
  };
}

const details = (access: AccessContext, cheque: FakeCheque) => ({
  cheque: chequeWire(access, cheque),
  drawer: cheque.drawer,
});

function list(context: RouteContext): void {
  const { access, visibility } = receiptReader(context);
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
  const { access, visibility } = receiptReader(context);
  const cheque = chequesOf(access).find((candidate) => candidate.id === id);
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

export const chequeRoutes: Route[] = [
  route('GET', PATH, list),
  route('POST', PATH, record),
  route('GET', `${PATH}/:cheque_id`, detail),
  route('POST', `${PATH}/:cheque_id/clear`, clear),
  route('POST', `${PATH}/:cheque_id/bounce`, bounce),
];
