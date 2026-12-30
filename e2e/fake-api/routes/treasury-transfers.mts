import { randomUUID } from 'node:crypto';
import { canSee, mutationVisibility } from '../access.mts';
import type { AccessContext, BranchVisibility } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type {
  FakeTill,
  FakeTillSession,
  FakeTreasuryEnd,
  FakeTreasuryTransfer,
} from '../state.mts';
import { UUID_PATTERN } from './business-calendar.mts';
import { makerCheckerRequired } from './settings.mts';
import {
  AMOUNT,
  audit,
  money,
  moveCash,
  notValid,
  openDay,
  pathId,
  reader,
  refuse,
  tillsOf,
  unseen,
  writer,
} from './tills.mts';

/**
 * Money between a vault, a bank account and a float (platform #576, `TreasuryTransferController`):
 * asked for, decided by a second person, sent by whoever may move it and confirmed where it arrives.
 * Mirrors the platform's status codes and check order.
 *
 * Not modelled: the approver's authority limit, the TRANSIT role of the mapping sets, and the
 * journals, which are ids alone.
 */

const PATH = '/api/v1/treasury-transfers';
const REQUEST = 'cash_transfer.request';
const APPROVE = 'cash_transfer.approve';
const STATUSES = [
  ...['PENDING', 'APPROVED', 'SENT', 'RECEIVED', 'REJECTED', 'WITHDRAWN', 'CANCELLED'],
];

const wireOf = (iso: string) => iso.split('-').reverse().join('-');
const isoOf = (wire: string) => wire.split('-').reverse().join('-');
const now = () => new Date().toISOString();

const transferWire = (transfer: FakeTreasuryTransfer) => {
  const { from, to } = transfer;
  const id = (end: FakeTreasuryEnd, kind: FakeTreasuryEnd['kind']) =>
    end.kind === kind ? end.id : null;
  return {
    id: transfer.id,
    from_till_id: id(from, 'VAULT'),
    from_settlement_account_id: id(from, 'ACCOUNT'),
    to_till_id: id(to, 'VAULT'),
    to_settlement_account_id: id(to, 'ACCOUNT'),
    amount: money(transfer.amount),
    currency_code: 'KES',
    expected_on: wireOf(transfer.expectedOn),
    status: transfer.status,
    request_reason: transfer.requestReason,
    requested_by: transfer.requestedBy,
    requested_at: transfer.requestedAt,
    decided_by: transfer.decidedBy,
    decided_at: transfer.decidedAt,
    decision_reason: transfer.decisionReason,
    self_approved: transfer.selfApproved,
    external_reference: transfer.reference,
    sent_journal_entry_id: transfer.sentJournalId,
    received_by: transfer.receivedBy,
    received_at: transfer.receivedAt,
    received_journal_entry_id: transfer.receivedJournalId,
    cancelled_by: transfer.cancelledBy,
    cancelled_at: transfer.cancelledAt,
    cancel_reason: transfer.cancelReason,
    row_version: 1,
  };
};

const transfersOf = ({ state, organisation }: AccessContext) =>
  (state.treasuryTransfers ??= []).filter(
    ({ organisationId }) => organisationId === organisation.id,
  );

const invalid = (detail: string) => refuse(422, 'cash_transfer_invalid', detail);

interface Place {
  branchId: string;
  usable: boolean;
  till: FakeTill | null;
}

function placeOf(access: AccessContext, { kind, id }: FakeTreasuryEnd): Place | null {
  if (kind === 'VAULT') {
    const till = tillsOf(access).find((one) => one.id === id);
    return till
      ? { branchId: till.branchId, usable: till.kind === 'VAULT' && till.status === 'ACTIVE', till }
      : null;
  }
  const account = access.state.settlementAccounts?.find((one) => one.id === id);
  return account?.organisationId === access.organisation.id
    ? {
        branchId: account.branchId,
        usable: account.status === 'APPROVED' && account.kind !== 'CHEQUE_CLEARING',
        till: null,
      }
    : null;
}

function known(access: AccessContext, end: FakeTreasuryEnd): Place {
  const place = placeOf(access, end);
  if (!place) throw invalid('Each end is a vault, a bank account or a float in use.');
  return place;
}

const visible =
  (access: AccessContext, visibility: BranchVisibility) =>
  ({ from, to }: FakeTreasuryTransfer) =>
    [from, to].some((end) => canSee(visibility, known(access, end).branchId));

function requireUsable(access: AccessContext, from: FakeTreasuryEnd, to: FakeTreasuryEnd): void {
  if ((from.kind === to.kind && from.id === to.id) || [from, to].every((e) => e.kind === 'VAULT')) {
    throw invalid('Money moves between two places, one of them a bank account or float.');
  }
  if (![from, to].every((end) => known(access, end).usable)) {
    throw invalid('Each end is a vault, a bank account or a float in use.');
  }
}

/** The vault of an end and its session of today, held by the caller unless `anybody`. */
function heldVault(
  access: AccessContext,
  place: Place,
  today: string,
  anybody = false,
): { till: FakeTill; session: FakeTillSession } | null {
  const { till } = place;
  if (!till) return null;
  const session = access.state.tillSessions?.find(
    ({ tillId, status, businessDate }) =>
      tillId === till.id && status === 'OPEN' && businessDate === today,
  );
  if (!session) throw refuse(409, 'till_session_not_open', 'Nobody holds the vault today.');
  if (!anybody && session.tellerId !== access.claims.userId) {
    throw refuse(403, 'till_session_not_teller', 'Only the person who holds the vault moves it.');
  }
  return { till, session };
}

const requireBranch = (access: AccessContext, { branchId }: Place) => {
  if (access.claims.branchId !== branchId) {
    throw problem(403, 'accounting.context_mismatch', 'The branch is not the active one.');
  }
};

async function request(context: RouteContext): Promise<void> {
  const body = objectBody(await readBody(context.req), [
    ...['from_till_id', 'from_settlement_account_id', 'to_till_id', 'to_settlement_account_id'],
    ...['amount', 'expected_on', 'reason'],
  ]);
  const end = (side: 'from' | 'to'): FakeTreasuryEnd => {
    const till = stringField(body, `${side}_till_id`, { required: false });
    const account = stringField(body, `${side}_settlement_account_id`, { required: false });
    if ((till === null) === (account === null)) throw notValid();
    return till === null ? { kind: 'ACCOUNT', id: account ?? '' } : { kind: 'VAULT', id: till };
  };
  const from = end('from');
  const to = end('to');
  const amount = stringField(body, 'amount', { required: true }) ?? '';
  const expected = stringField(body, 'expected_on', { required: true }) ?? '';
  const reason = stringField(body, 'reason', { required: false });
  if (!AMOUNT.test(amount) || !/^\d{2}-\d{2}-\d{4}$/.test(expected)) throw notValid();
  const access = writer(context, REQUEST);
  sendIdempotent(
    context,
    body,
    () => {
      const visibility = mutationVisibility(access, REQUEST);
      const source = placeOf(access, from);
      if (!source || !canSee(visibility, source.branchId) || !placeOf(access, to)) {
        throw unseen(visibility);
      }
      requireUsable(access, from, to);
      if (Number(amount) <= 0) throw invalid('The amount is above zero.');
      const expectedOn = isoOf(expected);
      if (expectedOn < openDay(access)) {
        throw invalid('The day it should arrive is the business date or later.');
      }
      const transfer: FakeTreasuryTransfer = {
        ...{ id: randomUUID(), organisationId: access.organisation.id, from, to, amount },
        ...{ expectedOn, status: 'PENDING', requestReason: reason },
        ...{ requestedBy: access.claims.userId, requestedAt: now() },
        ...{ decidedBy: null, decidedAt: null, decisionReason: null, selfApproved: false },
        ...{ reference: null, sentBy: null, sentJournalId: null },
        ...{ receivedBy: null, receivedAt: null, receivedJournalId: null },
        ...{ cancelledBy: null, cancelledAt: null, cancelReason: null },
      };
      (access.state.treasuryTransfers ??= []).push(transfer);
      audit(access, 'CASH_TRANSFER', transfer.id, 'treasury_transfer.request');
      return transferWire(transfer);
    },
    201,
  );
}

/** A transfer the caller may act on, by the branch of the end the act is about. */
function actedOn(
  access: AccessContext,
  id: string,
  code: string,
  side: 'from' | 'to' = 'from',
): { transfer: FakeTreasuryTransfer; place: Place } {
  const visibility = mutationVisibility(access, code);
  const transfer = transfersOf(access).find((candidate) => candidate.id === id);
  const place = transfer && known(access, transfer[side]);
  if (!transfer || !place || !canSee(visibility, place.branchId)) throw unseen(visibility);
  return { transfer, place };
}

const requireStatus = (
  { status }: FakeTreasuryTransfer,
  wanted: 'PENDING' | 'APPROVED' | 'SENT',
) => {
  if (status !== wanted) {
    throw refuse(409, `cash_transfer_not_${wanted.toLowerCase()}`, `It is not ${wanted}.`);
  }
};
const selfDecision = () =>
  refuse(403, 'cash_transfer_self_decision', 'The person who asked may not decide it.');
const reasoned = (reason: string | null) => {
  if (reason === null || reason.trim() === '') {
    throw refuse(422, 'reason_required', 'A reason is required.');
  }
  return reason;
};
const originOf = (id: string) =>
  ({ type: 'TREASURY_TRANSFER', id, number: null, memberId: null }) as const;

/** One act on a transfer: what it takes in the body, and what it does. */
const act =
  (
    name: string,
    fields: string[],
    code: string,
    run: (
      access: AccessContext,
      id: string,
      value: (field: string) => string | null,
    ) => FakeTreasuryTransfer,
  ) =>
  async (context: RouteContext): Promise<void> => {
    const id = pathId(context, 'treasury_transfer_id');
    const body = objectBody(await readBody(context.req), fields);
    const access = writer(context, code);
    sendIdempotent(context, body, () => {
      const transfer = run(access, id, (field) => stringField(body, field, { required: false }));
      audit(access, 'CASH_TRANSFER', id, `treasury_transfer.${name}`);
      return transferWire(transfer);
    });
  };

const approve = act('approve', [], APPROVE, (access, id) => {
  const { transfer } = actedOn(access, id, APPROVE);
  requireStatus(transfer, 'PENDING');
  const { userId } = access.claims;
  const own = transfer.requestedBy === userId;
  const secondPerson = makerCheckerRequired(
    access.state,
    access.organisation.id,
    'require_maker_checker_for_cash_transfers',
  );
  if (own && secondPerson) throw selfDecision();
  requireUsable(access, transfer.from, transfer.to);
  return Object.assign(transfer, {
    ...{ status: 'APPROVED', decidedBy: userId, decidedAt: now(), selfApproved: own },
  });
});

const reject = act('reject', ['reason'], APPROVE, (access, id, value) => {
  const { transfer } = actedOn(access, id, APPROVE);
  requireStatus(transfer, 'PENDING');
  const reason = reasoned(value('reason'));
  const { userId } = access.claims;
  if (transfer.requestedBy === userId) throw selfDecision();
  return Object.assign(transfer, {
    ...{ status: 'REJECTED', decidedBy: userId, decidedAt: now(), decisionReason: reason },
  });
});

const withdraw = act('withdraw', [], REQUEST, (access, id) => {
  const { transfer } = actedOn(access, id, REQUEST);
  requireStatus(transfer, 'PENDING');
  const { userId } = access.claims;
  if (transfer.requestedBy !== userId) {
    throw refuse(403, 'cash_transfer_not_requester', 'Only who asked may withdraw it.');
  }
  return Object.assign(transfer, { status: 'WITHDRAWN', decidedBy: userId, decidedAt: now() });
});

const send = act('send', ['external_reference'], REQUEST, (access, id, value) => {
  const { transfer, place } = actedOn(access, id, REQUEST);
  requireStatus(transfer, 'APPROVED');
  const held = heldVault(access, place, openDay(access));
  requireBranch(access, place);
  const amount = Number(transfer.amount);
  if (held) {
    if (Number(held.till.cashBalance) < amount) {
      throw refuse(409, 'till_cash_insufficient', 'The vault holds less than the transfer.');
    }
    moveCash(access, held.till, held.session, -amount, 'TRANSFER_OUT', originOf(id));
  }
  return Object.assign(transfer, {
    ...{ status: 'SENT', reference: value('external_reference'), sentBy: access.claims.userId },
    sentJournalId: randomUUID(),
  });
});

const receive = act(
  'receive',
  ['counted_amount', 'statement_line_id'],
  REQUEST,
  (access, id, value) => {
    const { transfer, place } = actedOn(access, id, REQUEST, 'to');
    requireStatus(transfer, 'SENT');
    const held = heldVault(access, place, openDay(access));
    const amount = Number(transfer.amount);
    if (held) {
      if (Number(value('counted_amount') ?? '') !== amount) {
        throw refuse(409, 'cash_transfer_miscounted', 'What was counted is not what was sent.');
      }
      requireBranch(access, place);
      const { cashBalance, cashLimit } = held.till;
      if (cashLimit !== null && Number(cashBalance) + amount > Number(cashLimit)) {
        throw refuse(409, 'till_limit_exceeded', 'The vault would hold more than its limit.');
      }
      moveCash(access, held.till, held.session, amount, 'TRANSFER_IN', originOf(id));
    } else {
      const line = access.state.statementLines?.find(
        (one) => one.id === value('statement_line_id'),
      );
      const statement = access.state.statements?.find((one) => one.id === line?.statementId);
      if (
        line?.result !== 'UNMATCHED' ||
        line.direction !== 'IN' ||
        Number(line.amount) !== amount ||
        statement?.accountId !== transfer.to.id
      ) {
        throw refuse(409, 'cash_transfer_not_on_statement', 'Name a line that shows the amount.');
      }
      requireBranch(access, place);
      Object.assign(line, { result: 'MATCHED', shows: { kind: 'TRANSFER', id } });
    }
    return Object.assign(transfer, {
      ...{ status: 'RECEIVED', receivedBy: access.claims.userId, receivedAt: now() },
      receivedJournalId: randomUUID(),
    });
  },
);

const cancel = act('cancel', ['reason'], APPROVE, (access, id, value) => {
  const { transfer, place } = actedOn(access, id, APPROVE);
  const reason = reasoned(value('reason'));
  const { userId } = access.claims;
  if (transfer.status === 'SENT') {
    const held = heldVault(access, place, openDay(access), true);
    requireBranch(access, place);
    if (transfer.sentBy === userId) {
      throw problem(403, 'accounting.journal_self_reversal', 'Another person reverses it.');
    }
    if (held) {
      const amount = Number(transfer.amount);
      moveCash(access, held.till, held.session, amount, 'REVERSAL', originOf(id));
    }
  } else {
    requireStatus(transfer, 'APPROVED');
  }
  return Object.assign(transfer, {
    ...{ status: 'CANCELLED', cancelledBy: userId, cancelledAt: now(), cancelReason: reason },
  });
});

export const treasuryTransferRoutes: Route[] = [
  route('GET', PATH, (context) => {
    const status = context.query.get('status');
    const before = context.query.get('expected_before');
    if (status !== null && !STATUSES.includes(status)) {
      throw problem(400, 'invalid_parameter', 'Invalid status.');
    }
    if (before !== null && !/^\d{2}-\d{2}-\d{4}$/.test(before)) {
      throw problem(400, 'invalid_parameter', 'Invalid expected_before.');
    }
    const { access, visibility } = reader(context);
    const rows = transfersOf(access)
      .filter(visible(access, visibility))
      .filter((transfer) => status === null || transfer.status === status)
      .filter(({ expectedOn }) => before === null || expectedOn < isoOf(before))
      .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
    sendJson(context.res, 200, pageOf(rows.map(transferWire), context.query));
  }),
  route('POST', PATH, request),
  route('GET', `${PATH}/:treasury_transfer_id`, (context) => {
    const id = context.params.treasury_transfer_id ?? '';
    if (!UUID_PATTERN.test(id)) {
      throw problem(400, 'invalid_parameter', 'Invalid treasury_transfer_id.');
    }
    const { access, visibility } = reader(context);
    const transfer = transfersOf(access).find((candidate) => candidate.id === id);
    if (!transfer || !visible(access, visibility)(transfer)) throw unseen(visibility);
    sendJson(context.res, 200, transferWire(transfer));
  }),
  ...Object.entries({ approve, reject, withdraw, send, receive, cancel }).map(([name, handler]) =>
    route('POST', `${PATH}/:treasury_transfer_id/${name}`, handler),
  ),
];
