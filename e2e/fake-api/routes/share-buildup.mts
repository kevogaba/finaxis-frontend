import { canSee } from '../access.mts';
import { problem, sendJson, UUID } from '../http.mts';
import { wireOfIso } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import { invalidParameter } from './members.mts';
import {
  cents,
  forbidden,
  movementsOf,
  reader,
  visibleAccount,
  wireAccount,
  wireAmount,
} from './share-accounts.mts';

/**
 * Members behind with their compulsory shares (`ShareBuildupController`, platform #560) and what each
 * nominee of a member who died receives (`ShareNomineeController`, #561). The platform works the
 * arrears out; here the seed states them.
 */
function arrears(context: RouteContext): void {
  const { access, visibility } = reader(context);
  const { query, state } = context;
  const id = (name: string) => {
    const value = query.get(name);
    if (value !== null && !UUID.test(value)) throw invalidParameter(name);
    return value;
  };
  const branchId = id('branch_id');
  const cursor = id('cursor');
  const size = Number(query.get('size') ?? '25');
  if (!Number.isInteger(size) || size < 1 || size > 100) throw invalidParameter('size');
  if (branchId !== null && !canSee(visibility, branchId)) throw forbidden();
  const rows = (state.shareArrears ?? [])
    .flatMap((row) => {
      const member = state.members?.find((each) => each.id === row.memberId);
      return member?.organisationId === access.organisation.id &&
        canSee(visibility, member.homeBranchId) &&
        (branchId === null || member.homeBranchId === branchId) &&
        (cursor === null || member.id > cursor)
        ? [{ row, member }]
        : [];
    })
    .sort((a, b) => a.member.id.localeCompare(b.member.id));
  const page = rows.slice(0, size);
  sendJson(context.res, 200, {
    items: page.map(({ row, member }) => ({
      member_id: member.id,
      member_number: member.memberNumber,
      branch_id: member.homeBranchId,
      admitted_on: member.admittedOn,
      milestone: row.milestone,
      due_on: wireOfIso(row.dueOn),
      currency_code: 'KES',
      required: row.required,
      paid: row.paid,
      shortfall: wireAmount(cents(row.required) - cents(row.paid)),
    })),
    next_cursor: rows.length > size ? (page.at(-1)?.member.id ?? null) : null,
    page_size: size,
  });
}

function nomineeParts(context: RouteContext): void {
  const { account } = visibleAccount(context);
  const { state } = context;
  const exit = state.memberExits?.find(
    ({ memberId, kind, status }) =>
      memberId === account.memberId && kind === 'DECEASED' && status === 'REQUESTED',
  );
  if (!exit) {
    throw problem(
      409,
      'shares.member_not_deceased',
      'The member has no exit under way because of their death.',
    );
  }
  const wire = wireAccount(state, account);
  const transferred = -movementsOf(state, account.id)
    .filter(({ type, valueDate }) => type === 'TRANSFER_OUT' && valueDate >= exit.noticeGivenOn)
    .reduce((total, { amount }) => total + cents(amount), 0);
  const total = cents(wire.paid_amount) + transferred;
  const nominees = (state.members?.find(({ id }) => id === account.memberId)?.relatedParties ?? [])
    .filter(({ kind }) => kind === 'NOMINEE')
    .map(({ id, allocationPercent }) => ({
      related_party_id: id,
      percent: allocationPercent ?? '0.00',
      units: Math.floor((total * Number(allocationPercent ?? 0)) / 100),
    }));
  const divided = nominees.reduce((sum, { units }) => sum + units, 0);
  sendJson(context.res, 200, {
    share_account_id: account.id,
    member_id: account.memberId,
    currency_code: wire.currency_code,
    total_amount: wireAmount(total),
    transferred_amount: wireAmount(transferred),
    remaining_amount: wire.paid_amount,
    undivided_amount: wireAmount(total - divided),
    nominees: nominees.map(({ units, ...nominee }) => ({ ...nominee, amount: wireAmount(units) })),
  });
}

export const shareBuildupRoutes: Route[] = [
  route('GET', '/api/v1/share-buildup-arrears', arrears),
  route('GET', '/api/v1/share-accounts/:account_id/nominee-parts', nomineeParts),
];
