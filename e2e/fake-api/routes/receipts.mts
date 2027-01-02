import { randomUUID } from 'node:crypto';
import {
  branchVisibility,
  canSee,
  mutationVisibility,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext, BranchVisibility } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField, UUID } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeMember, FakeObligation, FakeReceipt, FakeReceiptPart } from '../state.mts';
import { repay } from './loan-offsets.mts';
import { loanObligations } from './loans.mts';
import { businessDateOf, wireOf } from './fiscal-calendar.mts';
import { isoOfWire } from './members.mts';
import { AMOUNT, audit, findTill, money, notValid, openDay, pathId, refuse } from './tills.mts';
import { SESSIONS, unseen, writer } from './tills.mts';
import { approvalFor } from './teller-approvals.mts';

/**
 * Money received and what it paid, its slip, what a payment would pay, recording money that is
 * already in an account, and taking cash at the caller's own till (platform #573 and #578: `ReceiptController`, `MemberObligationController`,
 * `TellerController`, `HeldMoneyController`). Mirrors the platform's status codes and check order.
 *
 * Not modelled: a product that declines its part, and the ledger, whose journals are ids alone.
 */

const VIEW = 'receipt.view';
const RECORD = 'receipt.record';

export const receiptsOf = ({ state, organisation }: AccessContext) =>
  (state.receipts ??= []).filter(({ organisationId }) => organisationId === organisation.id);

const receiptWire = (receipt: FakeReceipt) => ({
  id: receipt.id,
  receipt_number: receipt.number,
  channel: receipt.channel,
  branch_id: receipt.branchId,
  settlement_account_id: receipt.accountId,
  till_session_id: receipt.sessionId,
  member_id: receipt.memberId,
  employer_id: receipt.employerId,
  parent_receipt_id: null,
  amount: money(receipt.amount),
  currency_code: 'KES',
  business_date: wireOf(receipt.businessDate),
  value_date: wireOf(receipt.valueDate),
  reference: receipt.reference,
  source: 'STAFF',
  status: receipt.status,
  split_by: receipt.byPolicy ? 'POLICY' : 'STATED',
  settlement_journal_id: receipt.id,
  recorded_by: receipt.recordedBy,
  recorded_at: receipt.recordedAt,
  reversed_at: receipt.reversedAt,
  row_version: 0,
});

const detailsWire = (receipt: FakeReceipt) => ({
  receipt: receiptWire(receipt),
  parts: receipt.parts.map((part) => ({
    id: part.id,
    type: part.type,
    reference: part.reference,
    branch_id: part.branchId,
    amount: money(part.amount),
    journal_entry_id: part.id,
    clearing_journal_id: null,
    reversal_journal_id: null,
  })),
  payer_reference: receipt.payer,
});

export function receiptReader(context: RouteContext): {
  access: AccessContext;
  visibility: BranchVisibility;
} {
  const access = requireContext(context);
  requireTenantContext(access);
  const visibility = branchVisibility(access, VIEW);
  if (visibility !== 'all' && visibility.size === 0) {
    throw problem(403, 'forbidden', `Missing permission: ${VIEW}.`);
  }
  return { access, visibility };
}

function dateParameter(context: RouteContext, name: string): string | null {
  const given = context.query.get(name);
  if (given === null) return null;
  if (!/^\d{2}-\d{2}-\d{4}$/.test(given)) {
    throw problem(400, 'invalid_parameter', `Invalid ${name}.`);
  }
  return isoOfWire(given);
}

function list(context: RouteContext): void {
  const { access, visibility } = receiptReader(context);
  const from = dateParameter(context, 'from');
  const to = dateParameter(context, 'to');
  const { query } = context;
  const branchId = query.get('branch_id');
  if (branchId !== null && !canSee(visibility, branchId)) throw unseen(visibility);
  const is = (name: string, value: string | null) => {
    const wanted = query.get(name);
    return wanted === null || wanted === value;
  };
  const number = query.get('receipt_number')?.trim().toUpperCase();
  const rows = receiptsOf(access)
    .filter(
      (receipt) =>
        canSee(visibility, receipt.branchId) &&
        is('branch_id', receipt.branchId) &&
        is('channel', receipt.channel) &&
        is('status', receipt.status) &&
        is('member_id', receipt.memberId) &&
        is('employer_id', receipt.employerId) &&
        (number === undefined || receipt.number === number) &&
        (from === null || receipt.businessDate >= from) &&
        (to === null || receipt.businessDate <= to),
    )
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
    .map(receiptWire);
  sendJson(context.res, 200, pageOf(rows, query));
}

function found(context: RouteContext): { access: AccessContext; receipt: FakeReceipt } {
  const id = pathId(context, 'receipt_id');
  const { access, visibility } = receiptReader(context);
  const receipt = receiptsOf(access).find((candidate) => candidate.id === id);
  if (!receipt || !canSee(visibility, receipt.branchId)) throw unseen(visibility);
  return { access, receipt };
}

function slip(context: RouteContext): void {
  const { access, receipt } = found(context);
  const { state } = access;
  const session = state.tillSessions?.find(({ id }) => id === receipt.sessionId);
  sendJson(context.res, 200, {
    organisation_name: access.organisation.displayName,
    branch_name: state.branches.find(({ id }) => id === receipt.branchId)?.name ?? '',
    till_code: state.tills?.find(({ id }) => id === session?.tillId)?.code ?? null,
    receipt_number: receipt.number,
    channel: receipt.channel,
    member_number: state.members?.find(({ id }) => id === receipt.memberId)?.memberNumber ?? null,
    amount: money(receipt.amount),
    currency_code: 'KES',
    business_date: wireOf(receipt.businessDate),
    recorded_at: receipt.recordedAt,
    reference: receipt.reference,
    parts: receipt.parts.map(({ type, reference, amount }) => ({
      ...{ type, reference },
      amount: money(amount),
    })),
    reversed: receipt.status === 'REVERSED',
    uncleared: receipt.status === 'UNCLEARED',
  });
}

const owedBy = (access: AccessContext, memberId: string): FakeObligation[] => [
  ...(access.state.obligations ?? []).filter((obligation) => obligation.memberId === memberId),
  ...loanObligations(
    access.state,
    memberId,
    businessDateOf(access.state, access.organisation.id) ?? '',
  ),
];

interface Plan {
  parts: { obligation: FakeObligation; amount: number }[];
  held: number;
}

/** What the by-laws have a payment pay: what is due, in order, and the rest is held. */
function planOf(obligations: readonly FakeObligation[], amount: number): Plan {
  let left = amount;
  const parts = obligations.flatMap((obligation) => {
    const paid = Math.min(left, Number(obligation.due));
    left -= paid;
    return paid > 0 ? [{ obligation, amount: paid }] : [];
  });
  return { parts, held: left };
}

export function payingMember(access: AccessContext, id: string): FakeMember {
  const member = access.state.members?.find(
    (candidate) => candidate.id === id && candidate.organisationId === access.organisation.id,
  );
  if (!member) throw problem(404, 'resource_not_found', 'Resource not found.');
  if (member.status === 'EXITED') {
    throw refuse(409, 'receipt_member_left', 'The member has left the society.');
  }
  return member;
}

export function amountOf(raw: string): number {
  if (/\.\d\d\d*[1-9]/.test(raw) || Number(raw) <= 0) {
    throw refuse(422, 'amount_invalid', 'The amount is positive and fits the currency.');
  }
  return Number(raw);
}

function obligations(context: RouteContext): void {
  const id = context.params.member_id ?? '';
  if (!UUID.test(id)) throw problem(400, 'invalid_parameter', 'Invalid member_id.');
  const raw = context.query.get('amount');
  if (raw !== null && !AMOUNT.test(raw)) {
    throw problem(400, 'invalid_parameter', 'The amount parameter must be a decimal amount.');
  }
  const access = requireContext(context);
  requireTenantContext(access);
  const visibility = mutationVisibility(access, RECORD);
  if (visibility !== 'all' && visibility.size === 0) {
    throw problem(403, 'forbidden', `Missing permission: ${RECORD}.`);
  }
  payingMember(access, id);
  const open = owedBy(access, id);
  const plan = raw === null ? null : planOf(open, amountOf(raw));
  const today = businessDateOf(access.state, access.organisation.id);
  sendJson(context.res, 200, {
    member_id: id,
    currency_code: 'KES',
    business_date: today && wireOf(today),
    obligations: open.map((obligation) => ({
      type: obligation.type,
      reference: obligation.reference,
      name: obligation.name,
      branch_id: obligation.branchId,
      due: money(obligation.due),
      due_since: obligation.dueSince && wireOf(obligation.dueSince),
      accepts: obligation.accepts && money(obligation.accepts),
    })),
    plan: plan && {
      parts: plan.parts.map(({ obligation, amount }) => ({
        ...{ type: obligation.type, reference: obligation.reference },
        ...{ branch_id: obligation.branchId, amount: amount.toFixed(2) },
      })),
      held: plan.held.toFixed(2),
    },
  });
}

/** A split somebody states: exact, or refused. */
function statedPlan(value: unknown, open: readonly FakeObligation[], amount: number): Plan {
  const split = objectBody(value, ['parts', 'held']);
  if (!Array.isArray(split.parts)) throw notValid();
  const parts = split.parts.map((part: unknown) => {
    const fields = objectBody(part, ['type', 'reference', 'amount']);
    const paid = Number(stringField(fields, 'amount', { required: true }));
    const obligation = open.find(
      ({ type, reference }) => type === fields.type && reference === fields.reference,
    );
    if (!obligation) throw refuse(422, 'split_obligation_unknown', 'Not something they can pay.');
    if (obligation.accepts !== null && paid > Number(obligation.accepts)) {
      throw refuse(422, 'split_obligation_exceeded', 'It takes less than that.');
    }
    return { obligation, amount: paid };
  });
  const held = Number(stringField(split, 'held', { required: false }) ?? '0');
  const sum = parts.reduce((total, part) => total + part.amount, held);
  if (Math.abs(sum - amount) > 0.001) {
    throw refuse(422, 'split_total_mismatch', 'The parts and what is held are the amount.');
  }
  return { parts, held };
}

/** Pays what a member can pay, as stated or as the by-laws have it, and holds the rest for them. */
export function paid(
  access: AccessContext,
  member: FakeMember,
  branchId: string,
  amount: number,
  split: unknown,
): { byPolicy: boolean; parts: FakeReceiptPart[] } {
  const open = owedBy(access, member.id);
  const byPolicy = split === undefined || split === null;
  const plan = byPolicy ? planOf(open, amount) : statedPlan(split, open, amount);
  if (plan.parts.some(({ obligation }) => obligation.branchId !== branchId)) {
    requirePermission(access, 'journal.post_inter_branch');
  }
  const parts: FakeReceiptPart[] = plan.parts.map((part) => {
    const { obligation } = part;
    // A loan is worked out from what happened to it, so the payment is booked on the loan itself.
    const loan =
      obligation.type === 'LOAN' &&
      access.state.loans?.find(({ id }) => id === obligation.reference);
    const on = businessDateOf(access.state, access.organisation.id);
    const repaid =
      loan && on ? repay(access.state, loan, on, part.amount, 'RECEIPT').done : undefined;
    if (!repaid) obligation.due = String(Math.max(0, Number(obligation.due) - part.amount));
    return {
      ...{ id: randomUUID(), type: obligation.type, reference: obligation.reference },
      ...{ branchId: obligation.branchId, amount: String(part.amount) },
      ...(repaid && { repaid }),
    };
  });
  if (plan.held > 0) {
    parts.push({
      ...{ id: randomUUID(), type: 'HELD', reference: member.id },
      ...{ branchId: member.homeBranchId, amount: String(plan.held) },
    });
  }
  return { byPolicy, parts };
}

export function keepReceipt(
  access: AccessContext,
  made: Omit<FakeReceipt, 'id' | 'organisationId' | 'number' | 'recordedBy' | 'reversedAt'>,
): FakeReceipt {
  const receipts = (access.state.receipts ??= []);
  const receipt: FakeReceipt = {
    ...{ id: randomUUID(), organisationId: access.organisation.id },
    number: `R${String(200 + receipts.length).padStart(8, '0')}`,
    ...{ recordedBy: access.claims.userId, reversedAt: null },
    ...made,
  };
  receipts.push(receipt);
  audit(access, 'RECEIPT', receipt.id, 'receipt.record');
  return receipt;
}

/** What each branch holds for a member: what was left over, less what was used or paid back since. */
export function heldFor(access: AccessContext, memberId: string): Map<string, number> {
  const held = new Map<string, number>();
  const add = (branchId: string, amount: number) => {
    held.set(branchId, (held.get(branchId) ?? 0) + amount);
  };
  for (const receipt of receiptsOf(access)) {
    if (receipt.memberId !== memberId || receipt.status === 'REVERSED') continue;
    if (receipt.channel === 'INTERNAL') add(receipt.branchId, -Number(receipt.amount));
    for (const part of receipt.parts) {
      if (part.type === 'HELD') add(part.branchId, Number(part.amount));
    }
  }
  for (const payout of access.state.payouts ?? []) {
    const { memberId: paid, sourceModule, status } = payout;
    if (paid !== memberId || sourceModule !== 'payments') continue;
    if (status !== 'FAILED' && status !== 'CANCELLED') add(payout.branchId, -Number(payout.amount));
  }
  return new Map([...held].filter(([, amount]) => amount > 0));
}

function heldMoney(context: RouteContext): void {
  const id = pathId(context, 'member_id');
  const { access, visibility } = receiptReader(context);
  const held = [...heldFor(access, id)].filter(([branchId]) => canSee(visibility, branchId));
  const member = access.state.members?.find(
    (one) => one.id === id && one.organisationId === access.organisation.id,
  );
  if (!member || (held.length === 0 && !canSee(visibility, member.homeBranchId))) {
    throw unseen(visibility);
  }
  sendJson(context.res, 200, {
    member_id: id,
    currency_code: 'KES',
    branches: held.map(([branchId, amount]) => ({
      ...{ branch_id: branchId, amount: amount.toFixed(2) },
    })),
  });
}

/** Pays what a member owes with money held for them: all of the amount, or nothing. */
async function applyHeld(context: RouteContext): Promise<void> {
  const id = pathId(context, 'member_id');
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['branch_id', 'amount', 'reference', 'split']);
  const branchId = stringField(body, 'branch_id', { required: true }) ?? '';
  const given = stringField(body, 'amount', { required: true }) ?? '';
  const reference = (stringField(body, 'reference', { required: true }) ?? '').trim().toUpperCase();
  if (!UUID.test(branchId) || !AMOUNT.test(given) || reference === '') throw notValid();
  const access = writer(context, RECORD);
  sendIdempotent(
    context,
    raw,
    () => {
      const visibility = mutationVisibility(access, RECORD);
      if (!canSee(visibility, branchId)) throw unseen(visibility);
      const amount = amountOf(given);
      const member = payingMember(access, id);
      const today = openDay(access);
      if ((heldFor(access, id).get(branchId) ?? 0) < amount) {
        throw refuse(409, 'held_money_insufficient', 'The society holds less than this.');
      }
      const usable = planOf(owedBy(access, id), amount).held === 0;
      if ((body.split === undefined || body.split === null) && !usable) {
        throw refuse(409, 'held_money_not_applied', 'The member owes less than this.');
      }
      const { byPolicy, parts } = paid(access, member, branchId, amount, body.split);
      const receipt = keepReceipt(access, {
        ...{ channel: 'INTERNAL', branchId, accountId: null, sessionId: null, memberId: id },
        ...{ employerId: null, amount: given, status: 'ALLOCATED', byPolicy, parts, reference },
        ...{ businessDate: today, valueDate: today, payer: null },
        recordedAt: new Date().toISOString(),
      });
      return detailsWire(receipt);
    },
    201,
  );
}

/** Money already in a bank account or float: a member's, an employer's, or nobody's yet. */
async function receive(context: RouteContext): Promise<void> {
  const raw = await readBody(context.req);
  const body = objectBody(raw, [
    ...['settlement_account_id', 'member_id', 'employer_id', 'amount', 'reference'],
    ...['value_date', 'payer_reference', 'split'],
  ]);
  const accountId = stringField(body, 'settlement_account_id', { required: true }) ?? '';
  const memberId = stringField(body, 'member_id', { required: false });
  const employerId = stringField(body, 'employer_id', { required: false });
  const given = stringField(body, 'amount', { required: true }) ?? '';
  const reference = (stringField(body, 'reference', { required: true }) ?? '').trim().toUpperCase();
  const arrived = stringField(body, 'value_date', { required: true }) ?? '';
  const payer = stringField(body, 'payer_reference', { required: false });
  const ids = [accountId, memberId, employerId].filter((id) => id !== null);
  if (!ids.every((id) => UUID.test(id)) || !AMOUNT.test(given)) throw notValid();
  if (!/^\d{2}-\d{2}-\d{4}$/.test(arrived) || reference === '') throw notValid();
  const access = writer(context, RECORD);
  sendIdempotent(
    context,
    raw,
    () => {
      const { state, organisation } = access;
      const visibility = mutationVisibility(access, RECORD);
      const account = state.settlementAccounts?.find(
        (one) => one.id === accountId && one.organisationId === organisation.id,
      );
      if (!account || !canSee(visibility, account.branchId)) throw unseen(visibility);
      if (account.status !== 'APPROVED') {
        throw refuse(409, 'settlement_account_not_approved', 'The account is not in use.');
      }
      if (account.kind === 'CHEQUE_CLEARING' || (memberId !== null && employerId !== null)) {
        throw refuse(422, 'receipt_account_invalid', 'Not an account money is received in.');
      }
      const today = openDay(access);
      const valueDate = isoOfWire(arrived);
      if (valueDate > today) {
        throw refuse(422, 'receipt_value_date_invalid', 'The money arrives after today.');
      }
      if (
        receiptsOf(access).some((one) => one.accountId === accountId && one.reference === reference)
      ) {
        throw refuse(409, 'receipt_reference_conflict', 'The reference was used for this account.');
      }
      const amount = amountOf(given);
      const member = memberId === null ? null : payingMember(access, memberId);
      const { byPolicy, parts } =
        member === null
          ? { byPolicy: true, parts: [] }
          : paid(access, member, account.branchId, amount, body.split);
      const receipt = keepReceipt(access, {
        channel: account.kind === 'BANK' ? 'BANK' : 'MOBILE_MONEY',
        ...{ branchId: account.branchId, accountId, sessionId: null, memberId, employerId },
        ...{ amount: given, byPolicy, parts, businessDate: today, valueDate, reference, payer },
        status: member !== null ? 'ALLOCATED' : employerId !== null ? 'SPLIT' : 'IN_SUSPENSE',
        recordedAt: new Date().toISOString(),
      });
      return detailsWire(receipt);
    },
    201,
  );
}

async function takeCash(context: RouteContext): Promise<void> {
  const id = pathId(context, 'till_session_id');
  const raw = await readBody(context.req);
  const body = objectBody(raw, [
    ...['member_id', 'amount', 'reference', 'payer_reference', 'split', 'teller_approval_id'],
  ]);
  const memberId = stringField(body, 'member_id', { required: true }) ?? '';
  const given = stringField(body, 'amount', { required: true }) ?? '';
  const reference = (stringField(body, 'reference', { required: true }) ?? '').trim().toUpperCase();
  const payer = stringField(body, 'payer_reference', { required: false });
  const approvalId = stringField(body, 'teller_approval_id', { required: false });
  if (!UUID.test(memberId) || !AMOUNT.test(given) || reference.length > 100) throw notValid();
  const access = writer(context, RECORD);
  sendIdempotent(
    context,
    raw,
    () => {
      const { state } = access;
      const visibility = mutationVisibility(access, RECORD);
      const session = state.tillSessions?.find((candidate) => candidate.id === id);
      if (!session) throw unseen(visibility);
      const till = findTill(access, session.tillId, visibility);
      if (session.tellerId !== access.claims.userId) {
        throw refuse(403, 'till_session_not_teller', 'Only the person who holds the till.');
      }
      if (session.status !== 'OPEN' || session.businessDate !== openDay(access)) {
        throw refuse(409, 'till_session_not_open', 'The session is not open today.');
      }
      if (till.kind === 'VAULT') throw refuse(409, 'till_not_for_members', 'This is a vault.');
      if (till.cashLimit !== null && Number(till.cashBalance) > Number(till.cashLimit)) {
        throw refuse(409, 'till_limit_exceeded', 'The till is above its limit.');
      }
      const amount = amountOf(given);
      const member = payingMember(access, memberId);
      if (receiptsOf(access).some((one) => one.sessionId === id && one.reference === reference)) {
        throw refuse(409, 'receipt_reference_conflict', 'The reference was used in this session.');
      }
      const approval = approvalFor(access, approvalId, { sessionId: id, memberId, amount });
      const { byPolicy, parts } = paid(access, member, till.branchId, amount, body.split);
      const now = new Date().toISOString();
      const receipt = keepReceipt(access, {
        ...{ channel: 'CASH', branchId: till.branchId, accountId: null, sessionId: id },
        ...{ memberId, employerId: null, amount: given, status: 'ALLOCATED', byPolicy },
        ...{ businessDate: session.businessDate, valueDate: session.businessDate },
        ...{ reference, payer, recordedAt: now, parts },
      });
      if (approval) Object.assign(approval, { status: 'USED', receiptId: receipt.id });
      till.cashBalance = String(Number(till.cashBalance) + amount);
      (state.tillMovements ??= []).push({
        ...{ id: randomUUID(), sessionId: id, type: 'RECEIPT', amount: given, at: now },
        origin: { type: 'RECEIPT', id: receipt.id, number: receipt.number, memberId },
      });
      return detailsWire(receipt);
    },
    201,
  );
}

export const receiptRoutes: Route[] = [
  route('GET', '/api/v1/receipts', list),
  route('POST', '/api/v1/receipts', receive),
  route('GET', '/api/v1/receipts/:receipt_id', (context) => {
    sendJson(context.res, 200, detailsWire(found(context).receipt));
  }),
  route('GET', '/api/v1/receipts/:receipt_id/slip', slip),
  route('GET', '/api/v1/members/:member_id/obligations', obligations),
  route('GET', '/api/v1/members/:member_id/held-money', heldMoney),
  route('POST', '/api/v1/members/:member_id/held-money/applications', applyHeld),
  route('POST', `${SESSIONS}/:till_session_id/receipts`, takeCash),
];
