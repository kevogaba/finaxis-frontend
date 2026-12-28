import {
  branchVisibility,
  canSee,
  mutationVisibility,
  requireContext,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext, BranchVisibility } from '../access.mts';
import { pageOf, problem, ProblemError, sendJson, UUID } from '../http.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeTreasuryEnd } from '../state.mts';
import { payableInCash, payoutsOf } from './payouts.mts';
import { receiptsOf } from './receipts.mts';
import { money, sessionWire, tillsOf } from './tills.mts';

/**
 * Everything in payments that waits for a decision (`PaymentApprovalController`): the kinds the
 * caller may decide, at the branches where they may, what holds up a teller first and then the
 * oldest. Whoever recorded a receipt is never shown the request to undo it.
 */

const APPROVALS = '/api/v1/payment-approvals';

interface Waiting {
  id: string;
  by: string | null;
  at: string;
  parent?: string;
  label?: string | null;
  member?: string | null;
  employer?: string | null;
  branch?: string;
  amount?: string | null;
  /** Who never decides it, whatever the setting says. */
  never?: string | null;
}
interface Kind {
  type: string;
  code: string;
  tenantWide?: true;
  waiting: (access: AccessContext) => Waiting[];
}

const pending = <T extends { status: string }>(rows: readonly T[] | undefined): T[] =>
  (rows ?? []).filter(({ status }) => status === 'PENDING');
const accountsOf = ({ state, organisation }: AccessContext) =>
  (state.settlementAccounts ?? []).filter((row) => row.organisationId === organisation.id);

function endOf(access: AccessContext, { kind, id }: FakeTreasuryEnd) {
  return kind === 'VAULT'
    ? tillsOf(access).find((till) => till.id === id)
    : accountsOf(access).find((account) => account.id === id);
}

const KINDS: readonly Kind[] = [
  {
    type: 'TELLER_APPROVAL',
    code: 'teller_transaction.approve',
    waiting: (access) =>
      pending(access.state.tellerApprovals).flatMap((row) => {
        const session = access.state.tillSessions?.find(({ id }) => id === row.sessionId);
        const till = tillsOf(access).find(({ id }) => id === session?.tillId);
        if (!till) return [];
        return {
          ...{ id: row.id, by: row.requestedBy, at: row.requestedAt, label: till.name },
          ...{ member: row.memberId, branch: till.branchId, amount: row.amount },
        };
      }),
  },
  {
    type: 'TILL_VARIANCE',
    code: 'till_session.supervise',
    waiting: (access) =>
      tillsOf(access).flatMap((till) =>
        (access.state.tillSessions ?? [])
          .filter((row) => row.tillId === till.id && row.varianceStatus === 'PENDING')
          .map((row) => ({
            ...{ id: row.id, parent: till.id, by: row.tellerId, at: row.closedAt ?? row.openedAt },
            ...{ label: till.name, branch: till.branchId },
            amount: sessionWire(row).variance,
          })),
      ),
  },
  {
    type: 'CASH_TRANSFER',
    code: 'cash_transfer.approve',
    waiting: (access) =>
      pending(access.state.cashTransfers).flatMap((row) => {
        const from = tillsOf(access).find(({ id }) => id === row.fromTillId);
        const to = tillsOf(access).find(({ id }) => id === row.toTillId);
        if (!from || !to) return [];
        return {
          ...{ id: row.id, by: row.requestedBy, at: row.requestedAt, amount: row.amount },
          ...{ label: `${from.name} to ${to.name}`, branch: from.branchId },
        };
      }),
  },
  {
    type: 'TREASURY_TRANSFER',
    code: 'cash_transfer.approve',
    waiting: (access) =>
      pending(access.state.treasuryTransfers).flatMap((row) => {
        const [from, to] = [endOf(access, row.from), endOf(access, row.to)];
        if (!from || !to) return [];
        return {
          ...{ id: row.id, by: row.requestedBy, at: row.requestedAt, amount: row.amount },
          ...{ label: `${from.name} to ${to.name}`, branch: from.branchId },
        };
      }),
  },
  {
    type: 'RECEIPT_REVERSAL',
    code: 'receipt.approve_reversal',
    waiting: (access) =>
      pending(access.state.undoRequests).flatMap((row) => {
        const receipt = receiptsOf(access).find(({ id }) => id === row.receiptId);
        if (!receipt) return [];
        return {
          ...{ id: row.id, parent: receipt.id, by: row.requestedBy, at: row.requestedAt },
          ...{ label: receipt.number, member: receipt.memberId, branch: receipt.branchId },
          ...{ amount: receipt.amount, never: receipt.recordedBy },
        };
      }),
  },
  {
    type: 'SUSPENSE_RESOLUTION',
    code: 'suspense.approve',
    waiting: (access) =>
      (access.state.suspenseItems ?? []).flatMap((item) => {
        const receipt = receiptsOf(access).find(({ id }) => id === item.receiptId);
        const claim = pending(item.claims)[0];
        if (!receipt || !claim) return [];
        return {
          ...{ id: claim.id, parent: item.id, by: claim.requestedBy, at: claim.requestedAt },
          ...{ label: receipt.number, member: claim.memberId, employer: claim.employerId },
          ...{ branch: receipt.branchId, amount: receipt.amount },
        };
      }),
  },
  {
    type: 'PAYOUT',
    code: 'payout.approve',
    waiting: (access) =>
      pending(payoutsOf(access))
        .filter(({ channel }) => channel === 'CASH' || channel === 'CHEQUE')
        .filter((row) => !payableInCash(row))
        .map((row) => ({
          ...{ id: row.id, by: row.requestedBy, at: row.requestedAt, label: row.number },
          ...{ member: row.memberId, branch: row.branchId, amount: row.amount },
        })),
  },
  {
    type: 'PAYOUT_BATCH',
    code: 'payout.approve',
    tenantWide: true,
    waiting: (access) =>
      pending(access.state.paymentFiles).map((row) => ({
        ...{ id: row.id, by: row.proposedBy, at: row.proposedAt, amount: row.total },
        label: accountsOf(access).find(({ id }) => id === row.accountId)?.name ?? null,
      })),
  },
  {
    type: 'CHECKOFF_REMITTANCE',
    code: 'checkoff.approve',
    tenantWide: true,
    waiting: (access) =>
      pending(access.state.remittances).map((row) => ({
        ...{ id: row.id, parent: row.cycleId, by: row.submittedBy },
        ...{ at: row.submittedAt ?? row.uploadedAt },
        employer: access.state.checkoffCycles?.find(({ id }) => id === row.cycleId)?.employerId,
        amount: String(
          (access.state.remittanceLines ?? [])
            .filter(({ remittanceId }) => remittanceId === row.id)
            .reduce((sum, { unpaid }) => sum + Number(unpaid), 0),
        ),
      })),
  },
  {
    type: 'MEMBER_PAYOUT_ACCOUNT',
    code: 'member_payout_account.approve',
    waiting: (access) =>
      pending(access.state.payoutAccounts).map((row) => ({
        ...{ id: row.id, by: row.proposedBy, at: row.proposedAt, member: row.memberId },
        branch: access.state.members?.find(({ id }) => id === row.memberId)?.homeBranchId,
      })),
  },
  {
    type: 'SETTLEMENT_ACCOUNT',
    code: 'settlement_account.approve',
    tenantWide: true,
    waiting: (access) =>
      pending(accountsOf(access)).map((row) => ({
        ...{ id: row.id, by: row.proposedBy, at: row.proposedAt, label: row.name },
        branch: row.branchId,
      })),
  },
];

/** Where the caller may decide it, or null when nowhere. */
function decides(access: AccessContext, kind: Kind): BranchVisibility | null {
  // A code held nowhere is no error here: the kind is only absent.
  const held = branchVisibility(access, kind.code);
  if (held !== 'all' && held.size === 0) return null;
  try {
    const visibility = mutationVisibility(access, kind.code);
    return visibility === 'all' || (!kind.tenantWide && visibility.size > 0) ? visibility : null;
  } catch (error) {
    if (error instanceof ProblemError) return null;
    throw error;
  }
}

function heldBy(context: RouteContext) {
  const access = requireContext(context);
  requireTenantContext(access);
  const held = KINDS.flatMap((kind) => {
    const visibility = decides(access, kind);
    return visibility === null ? [] : [{ kind, visibility }];
  });
  if (held.length === 0) throw missing('teller_transaction.approve');
  return { access, held };
}
const missing = (code: string) => problem(403, 'forbidden', `Missing permission: ${code}.`);

function ownOf({ query }: RouteContext): boolean {
  const own = query.get('own') ?? 'false';
  if (own !== 'true' && own !== 'false') throw problem(400, 'invalid_parameter', 'Invalid own.');
  return own === 'true';
}

const waitingFor = (
  access: AccessContext,
  { kind, visibility }: { kind: Kind; visibility: BranchVisibility },
  own: boolean,
) =>
  kind
    .waiting(access)
    .filter(({ by }) => (by === access.claims.userId) === own)
    .filter(({ never }) => never !== access.claims.userId)
    .filter(({ branch }) => branch === undefined || canSee(visibility, branch))
    .map((row) => ({ type: kind.type, ...row }));

function list(context: RouteContext): void {
  const { access, held } = heldBy(context);
  const { query, res } = context;
  const type = query.get('type');
  const branchId = query.get('branch_id');
  const own = ownOf(context);
  const asked = KINDS.find((kind) => kind.type === type);
  if (type !== null && !asked) throw problem(400, 'invalid_parameter', 'Invalid type.');
  if (branchId !== null && !UUID.test(branchId)) {
    throw problem(400, 'invalid_parameter', 'Invalid branch_id.');
  }
  if (asked && !held.some(({ kind }) => kind === asked)) throw missing(asked.code);
  const urgent = (row: { type: string }) => (row.type === 'TELLER_APPROVAL' ? 0 : 1);
  const rows = held
    .filter(({ kind }) => !asked || kind === asked)
    .flatMap((each) => waitingFor(access, each, own))
    .filter(({ branch }) => branchId === null || branch === branchId)
    .sort((a, b) => urgent(a) - urgent(b) || a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  const wire = (row: (typeof rows)[number]) => ({
    ...{ type: row.type, record_id: row.id, parent_record_id: row.parent ?? null },
    ...{ label: row.label ?? null, member_id: row.member ?? null },
    ...{ employer_id: row.employer ?? null, branch_id: row.branch ?? null },
    amount: row.amount === null || row.amount === undefined ? null : money(row.amount),
    // Every till and account of the fake institution is in its own currency.
    currency_code: row.amount === null || row.amount === undefined ? null : 'KES',
    ...{ requested_by: row.by, requested_at: row.at },
  });
  sendJson(res, 200, pageOf(rows.map(wire), query));
}

function counts(context: RouteContext): void {
  const { access, held } = heldBy(context);
  const own = ownOf(context);
  const byType = held.map(
    (each) => [each.kind.type, waitingFor(access, each, own).length] as const,
  );
  sendJson(context.res, 200, {
    total: byType.reduce((sum, [, count]) => sum + count, 0),
    by_type: Object.fromEntries(byType),
  });
}

export const paymentApprovalRoutes: readonly Route[] = [
  route('GET', APPROVALS, list),
  route('GET', `${APPROVALS}/pending-count`, counts),
];
