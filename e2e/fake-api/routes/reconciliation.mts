import { makerCheckerRequired } from './settings.mts';
import { requireContext, requirePermission, requireTenantContext } from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField, UUID } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { entriesOf, sumAtStorageScale, wireOfIso } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeDifference, FakeReconciled, FakeStatementLine } from '../state.mts';
import { ensureManualJournalsSeeded } from './manual-journals.mts';
import { audit, notValid, pathId, refuse, writer } from './tills.mts';

/**
 * What the statements and the books don't agree on (platform #579, V121,
 * `ReconciliationController`), checked tenant-wide. Mirrors the platform's status codes and check
 * order. Not modelled: who posted to the account since it was last compared (part of who may settle),
 * the payouts and files a match confirms, and the matching that runs anew once a receipt was undone.
 */

const ALL = '/api/v1/reconciliation-exceptions';
const ONE = `${ALL}/:exception_id`;
const VIEW = 'statement.view';
const RESOLVE = 'reconciliation_exception.resolve';
const FITS: Record<string, readonly FakeDifference['problem'][]> = {
  MATCHED: ['UNEXPLAINED_IN', 'UNEXPLAINED_OUT', 'AMOUNT_DIFFERS'],
  JOURNAL_POSTED: ['UNEXPLAINED_IN', 'UNEXPLAINED_OUT', 'AMOUNT_DIFFERS'],
  REVERSED: ['AMOUNT_DIFFERS', 'NOT_ON_STATEMENT'],
  PROVIDER_CORRECTED: ['UNEXPLAINED_IN', 'UNEXPLAINED_OUT', 'AMOUNT_DIFFERS'],
  ACCEPTED: [
    ...(['UNEXPLAINED_IN', 'UNEXPLAINED_OUT', 'AMOUNT_DIFFERS'] as const),
    ...(['NOT_ON_STATEMENT', 'BALANCE_DIFFERS'] as const),
  ],
};
const RECORD_KINDS = ['RECEIPT', 'PAYOUT', 'TRANSFER', 'PAYOUT_BATCH'];

const wire = (one: FakeDifference) => ({
  id: one.id,
  reason: one.problem,
  settlement_account_id: one.accountId,
  statement_line_id: one.lineId,
  record_kind: one.record?.kind ?? null,
  record_id: one.record?.id ?? null,
  statement_import_id: one.statementId,
  status: one.open ? 'OPEN' : 'RESOLVED',
  opened_on: wireOfIso(one.foundOn),
  resolve_by: one.settleBy === null ? null : wireOfIso(one.settleBy),
  escalated_on: one.escalatedOn === null ? null : wireOfIso(one.escalatedOn),
  resolution: one.resolution,
  resolved_by: one.settledBy,
  resolved_at: one.settledAt,
  resolution_journal_id: one.journalId,
  resolution_note: one.note,
  independence_waived: one.involved,
});

const lineWire = (line: FakeStatementLine) => ({
  id: line.id,
  statement_import_id: line.statementId,
  booked_on: wireOfIso(line.bookedOn),
  direction: line.direction,
  amount: line.amount,
  reference: line.reference,
  details: line.details,
  counterparty: line.counterparty,
});

const differencesOf = ({ state, organisation }: AccessContext) =>
  (state.differences ??= []).filter(({ organisationId }) => organisationId === organisation.id);
const lineOf = ({ state }: AccessContext, { lineId }: FakeDifference) =>
  state.statementLines?.find(({ id }) => id === lineId);

function reader(context: RouteContext): AccessContext {
  const access = requireContext(context);
  requireTenantContext(access);
  requirePermission(access, VIEW);
  return access;
}

function found(context: RouteContext, access: AccessContext): FakeDifference {
  const id = pathId(context, 'exception_id');
  const one = differencesOf(access).find((difference) => difference.id === id);
  if (!one) throw problem(404, 'resource_not_found', 'Not found.');
  return one;
}

const minor = (amount: string) => Math.round(Number(amount) * 100);

/** What we recorded, with who had a part in it. */
function recordOf({ state }: AccessContext, record: FakeReconciled) {
  if (record.kind === 'RECEIPT') {
    const receipt = state.receipts?.find(({ id }) => id === record.id);
    return (
      receipt && {
        ...{ accountId: receipt.accountId, amount: receipt.amount, people: [receipt.recordedBy] },
        ...{ undone: receipt.status === 'REVERSED', direction: 'IN' },
      }
    );
  }
  if (record.kind === 'PAYOUT') {
    const payout = state.payouts?.find(({ id }) => id === record.id);
    return (
      payout && {
        ...{ accountId: payout.accountId, amount: payout.amount, direction: 'OUT' },
        people: [payout.requestedBy, payout.decidedBy],
        undone: payout.status === 'FAILED' || payout.status === 'CANCELLED',
      }
    );
  }
  const file = state.paymentFiles?.find(({ id }) => id === record.id);
  return (
    file && {
      ...{ accountId: file.accountId, amount: file.total, direction: 'OUT', undone: false },
      people: [file.proposedBy, file.decidedBy],
    }
  );
}

interface Settlement {
  resolution: string;
  record: FakeReconciled | null;
  journalId: string | null;
}

function carryOut(access: AccessContext, one: FakeDifference, sent: Settlement): void {
  const line = lineOf(access, one);
  if (sent.resolution === 'MATCHED' && line && sent.record) {
    const record = recordOf(access, sent.record);
    const back = record?.undone === true && record.direction !== line.direction;
    if (record?.accountId !== one.accountId || (record.direction !== line.direction && !back)) {
      throw refuse(422, 'reconciliation_record_unknown', 'The account has no such record.');
    }
    const shown = access.state.statementLines?.some(({ shows }) => shows?.id === sent.record?.id);
    if (minor(record.amount) !== minor(line.amount) || shown) {
      throw refuse(409, 'reconciliation_record_mismatch', 'It is not what the line shows.');
    }
    line.result = 'MATCHED';
    line.shows = sent.record;
  } else if (sent.resolution === 'JOURNAL_POSTED' && line) {
    explain(access, one, line, sent.journalId);
    line.result = 'EXPLAINED';
  } else if (sent.resolution === 'REVERSED') {
    if (one.record === null || recordOf(access, one.record)?.undone !== true) {
      throw refuse(409, 'reconciliation_not_reversed', 'It was not undone.');
    }
  } else if (line) {
    line.result = 'IGNORED';
  }
}

/** The journal must put on the account exactly what the books miss. */
function explain(
  access: AccessContext,
  one: FakeDifference,
  line: FakeStatementLine,
  journalId: string | null,
): void {
  ensureManualJournalsSeeded(access.state);
  const ledgerId = access.state.settlementAccounts?.find(
    ({ id }) => id === one.accountId,
  )?.glAccountId;
  const entry = entriesOf(access.state).find(({ id }) => id === journalId);
  const lines = entry?.lines.filter(({ accountId }) => accountId === ledgerId) ?? [];
  if (!entry || lines.length === 0) {
    throw refuse(422, 'reconciliation_journal_unknown', 'No standing journal is on the account.');
  }
  const on = (side: string) =>
    minor(sumAtStorageScale(lines.filter((l) => l.side === side).map((l) => l.functionalAmount)));
  const booked = one.record ? minor(recordOf(access, one.record)?.amount ?? '0') : 0;
  const missing = (minor(line.amount) - booked) * (line.direction === 'IN' ? 1 : -1);
  const used = differencesOf(access).some((other) => other.journalId === journalId);
  if (entry.request.sourceModule === 'payments' || on('DEBIT') - on('CREDIT') !== missing || used) {
    throw refuse(409, 'reconciliation_journal_mismatch', 'Not exactly what is missing.');
  }
}

function settlementOf(body: Record<string, unknown>): Settlement {
  const resolution = stringField(body, 'resolution', { required: true }) ?? '';
  if (!(resolution in FITS)) throw notValid();
  const journalId = stringField(body, 'journal_id', { required: false });
  if (journalId !== null && !UUID.test(journalId)) throw notValid();
  let record: FakeReconciled | null = null;
  if (body.record !== null && body.record !== undefined) {
    const named = objectBody(body.record, ['kind', 'record_id']);
    const kind = stringField(named, 'kind', { required: true }) ?? '';
    const id = stringField(named, 'record_id', { required: true }) ?? '';
    if (!RECORD_KINDS.includes(kind) || !UUID.test(id)) throw notValid();
    record = { kind: kind as FakeReconciled['kind'], id };
  }
  return { resolution, record, journalId };
}

async function resolve(context: RouteContext): Promise<void> {
  const body = objectBody(await readBody(context.req), [
    'resolution',
    'record',
    'journal_id',
    'note',
  ]);
  const access = writer(context, RESOLVE);
  const sent = settlementOf(body);
  const note = (stringField(body, 'note', { required: true }) ?? '').trim();
  if (note === '' || Array.from(note).length > 500) throw notValid();
  sendIdempotent(context, body, () => {
    requirePermission(access, RESOLVE);
    const one = found(context, access);
    if (!one.open) throw refuse(409, 'reconciliation_already_resolved', 'It was settled already.');
    const fits =
      FITS[sent.resolution]?.includes(one.problem) === true &&
      (sent.record !== null) === (sent.resolution === 'MATCHED') &&
      (sent.journalId !== null) === (sent.resolution === 'JOURNAL_POSTED');
    if (!fits) {
      throw refuse(422, 'reconciliation_resolution_invalid', 'It does not settle this.');
    }
    const me = access.membership.userId;
    const statement = access.state.statements?.find(
      ({ id }) => id === (lineOf(access, one)?.statementId ?? one.statementId),
    );
    const records = [one.record, sent.record].filter((record) => record !== null);
    const people = [
      statement?.uploadedBy,
      ...records.flatMap((record) => recordOf(access, record)?.people ?? []),
    ];
    const involved = people.includes(me);
    if (
      involved &&
      makerCheckerRequired(
        access.state,
        access.organisation.id,
        'require_maker_checker_for_payment_exceptions',
      )
    ) {
      throw refuse(403, 'reconciliation_not_independent', 'Somebody else has to settle it.');
    }
    carryOut(access, one, sent);
    Object.assign(one, {
      ...{ open: false, resolution: sent.resolution, settledBy: me, note, involved },
      ...{ settledAt: new Date().toISOString(), journalId: sent.journalId },
    });
    audit(access, 'reconciliation_exception', one.id, 'reconciliation.resolve');
    return { ...wire(one), resolution_note: null };
  });
}

function list(context: RouteContext): void {
  const access = reader(context);
  const { query } = context;
  const [status, reason] = [query.get('status'), query.get('reason')];
  const accountId = query.get('settlement_account_id');
  const rows = differencesOf(access)
    .filter(({ open }) => status === null || open === (status === 'OPEN'))
    .filter((one) => (reason ?? one.problem) === one.problem)
    .filter((one) => (accountId ?? one.accountId) === one.accountId)
    .sort((a, b) => a.foundOn.localeCompare(b.foundOn) || a.id.localeCompare(b.id));
  sendJson(context.res, 200, pageOf(rows.map(wire), query));
}

export const reconciliationRoutes: Route[] = [
  route('GET', ALL, list),
  route('GET', ONE, (context) => {
    const access = reader(context);
    const one = found(context, access);
    const line = lineOf(access, one);
    sendJson(context.res, 200, { exception: wire(one), line: line ? lineWire(line) : null });
  }),
  route('POST', `${ONE}/resolve`, resolve),
];
