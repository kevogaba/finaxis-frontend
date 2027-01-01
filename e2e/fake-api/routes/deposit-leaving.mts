import { mutationVisibility, requireContext, requireTenantContext } from '../access.mts';
import type { AccessContext, BranchVisibility } from '../access.mts';
import { objectBody, pageOf, problem, readBody, reasonField, UUID } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { wireOfIso } from '../ledger.mts';
import { sendNamed } from '../named.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeDepositOffset, FakeDepositRefund } from '../state.mts';
import { BOSA, productOf, reader, refuse, SAVINGS, seen } from './deposit-accounts.mts';
import { invalidParameter } from './members.mts';
import { unseen } from './savings-withdrawals.mts';

/**
 * What leavers were paid back and the loans to be paid from deposits (platform #600,
 * `LeavingControllers`). An offset is approved on its loan (loan-offsets.mts), so no route here approves one.
 */

type Family = typeof BOSA;
type Row = FakeDepositRefund | FakeDepositOffset;

function rowsOf<Kept extends Row>(
  context: RouteContext,
  family: Family,
  kept: readonly Kept[] | undefined,
  access: AccessContext,
  visibility: BranchVisibility,
) {
  const accounts = seen(context, family, access.organisation.id, visibility);
  return (kept ?? [])
    .flatMap((row) => {
      const account = accounts.find(({ id }) => id === row.accountId);
      return account ? [{ row, account }] : [];
    })
    .sort((a, b) => b.row.id.localeCompare(a.row.id));
}

type Found<Kept extends Row> = ReturnType<typeof rowsOf<Kept>>[number];

const shared = (context: RouteContext, { row, account }: Found<Row>) => ({
  id: row.id,
  account_id: account.id,
  account_number: account.accountNumber,
  member_id: account.memberId,
  branch_id: account.branchId,
  amount: row.amount,
  currency_code: productOf(context.state, account).currencyCode,
  status: row.status,
  row_version: 0,
});

const wireRefund = (context: RouteContext, found: Found<FakeDepositRefund>) => ({
  ...shared(context, found),
  member_exit_id: found.row.exitId,
  nominee_id: found.row.nomineeId,
  attempt: found.row.attempt,
  created_at: found.row.createdAt,
});

const wireOffset = (context: RouteContext, found: Found<FakeDepositOffset>) => ({
  ...shared(context, found),
  obligation_reference: found.row.loan,
  principal: found.row.parts?.principal ?? null,
  interest: found.row.parts?.interest ?? null,
  fees: found.row.parts?.fees ?? null,
  notice_given_on: wireOfIso(found.row.noticeGivenOn),
  request_reason: found.row.reason,
  requested_by: found.row.askedBy,
  requested_at: found.row.askedAt,
  decided_by: found.row.decidedBy,
  decided_at: found.row.decidedAt,
  decision_reason: found.row.decisionReason,
  self_approved: false,
});

const one = <Kept extends Row>(
  context: RouteContext,
  rows: readonly Found<Kept>[],
  visibility: BranchVisibility,
): Found<Kept> => {
  const id = context.params.id ?? '';
  if (!UUID.test(id)) throw invalidParameter('id');
  const found = rows.find(({ row }) => row.id === id);
  if (!found) throw unseen(visibility);
  return found;
};

function reads<Kept extends Row>(
  path: string,
  family: Family,
  statuses: readonly string[],
  kept: (context: RouteContext) => readonly Kept[] | undefined,
  wire: (context: RouteContext, found: Found<Kept>) => object,
): Route[] {
  return [
    route('GET', path, (context) => {
      const { access, visibility } = reader(context, family);
      const status = context.query.get('status');
      if (status !== null && !statuses.includes(status)) throw invalidParameter('status');
      const page = pageOf(
        rowsOf(context, family, kept(context), access, visibility).filter(
          ({ row }) => status === null || row.status === status,
        ),
        context.query,
      );
      sendNamed(context, { ...page, items: page.items.map((found) => wire(context, found)) });
    }),
    route('GET', `${path}/:id`, (context) => {
      const { access, visibility } = reader(context, family);
      const rows = rowsOf(context, family, kept(context), access, visibility);
      sendNamed(context, wire(context, one(context, rows, visibility)));
    }),
  ];
}

const act = <Kept extends Row>(
  path: string,
  family: Family,
  code: string,
  fields: readonly string[],
  kept: (context: RouteContext) => readonly Kept[] | undefined,
  perform: (access: AccessContext, found: Found<Kept>, body: Record<string, unknown>) => void,
): Route =>
  route('POST', path, async (context) => {
    const access = requireContext(context);
    requireTenantContext(access);
    const visibility = mutationVisibility(access, code);
    const raw = (await readBody(context.req)) ?? {};
    const body = objectBody(raw, [...fields]);
    sendIdempotent(context, raw, () => {
      const found = one(
        context,
        rowsOf(context, family, kept(context), access, visibility),
        visibility,
      );
      perform(access, found, body);
      return { id: found.row.id, status: found.row.status, row_version: 0 };
    });
  });

function routesOf(slug: string, code: string, family: Family): Route[] {
  const refunds = `/api/v1/deposits/${slug}-refunds`;
  const offsets = `/api/v1/deposits/${slug}-offsets`;
  const keptRefunds = ({ state }: RouteContext) => state.depositRefunds;
  const keptOffsets = ({ state }: RouteContext) => state.depositOffsets;
  const decide = (
    row: FakeDepositOffset,
    access: AccessContext,
    status: 'REJECTED' | 'WITHDRAWN',
    decisionReason: string | null,
  ) => {
    if (row.status !== 'PENDING') throw refuse(409, 'offset_not_pending', 'Already decided.');
    const own = row.askedBy === access.claims.userId;
    if (status === 'REJECTED' && own) throw refuse(403, 'offset_self_decision', 'Your own.');
    if (status === 'WITHDRAWN' && !own) throw refuse(403, 'offset_not_requester', 'Not yours.');
    Object.assign(row, {
      ...{ status, decisionReason, decidedBy: access.claims.userId },
      decidedAt: new Date().toISOString(),
    });
  };
  return [
    ...reads(refunds, family, ['SENT', 'OWED'], keptRefunds, wireRefund),
    act(
      `${refunds}/:id/pay-again`,
      family,
      family.approve,
      [],
      keptRefunds,
      (access, { row, account }) => {
        if (row.status !== 'OWED') throw refuse(409, 'refund_not_owed', 'Not owed.');
        if (access.claims.branchId !== account.branchId) {
          throw problem(403, 'accounting.context_mismatch', 'The branch is not the active one.');
        }
        Object.assign(row, { status: 'SENT', attempt: row.attempt + 1 });
      },
    ),
    ...reads(
      offsets,
      family,
      ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'],
      keptOffsets,
      wireOffset,
    ),
    act(`${offsets}/:id/reject`, family, code, ['reason'], keptOffsets, (access, { row }, body) => {
      decide(row, access, 'REJECTED', reasonField(body, true));
    }),
    act(`${offsets}/:id/withdraw`, family, code, [], keptOffsets, (access, { row }) => {
      decide(row, access, 'WITHDRAWN', null);
    }),
  ];
}

export const depositLeavingRoutes: readonly Route[] = [
  ...routesOf('bosa', 'bosa_deposit.offset', BOSA),
  ...routesOf('savings', 'savings.offset', SAVINGS),
];
