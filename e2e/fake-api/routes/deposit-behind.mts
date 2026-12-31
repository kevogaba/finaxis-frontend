import { canSee } from '../access.mts';
import { sendJson, UUID } from '../http.mts';
import { wireOfIso } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import { BOSA, reader } from './deposit-accounts.mts';
import { invalidParameter } from './members.mts';
import { forbidden } from './share-accounts.mts';

/**
 * Members behind with their monthly deposits (`ContributionArrearsController`, platform #598). The
 * platform works them out; here the seed states them.
 */
function arrears(context: RouteContext): void {
  const { access, visibility } = reader(context, BOSA);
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
  const rows = (state.depositArrears ?? [])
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
      ...{ member_id: member.id, member_number: member.memberNumber },
      ...{ branch_id: member.homeBranchId, currency_code: 'KES' },
      ...{ overdue: row.overdue, expected: row.expected, overdue_since: wireOfIso(row.since) },
    })),
    next_cursor: rows.length > size ? (page.at(-1)?.member.id ?? null) : null,
    page_size: size,
  });
}

export const depositBehindRoutes: readonly Route[] = [
  route('GET', '/api/v1/deposits/bosa-contribution-arrears', arrears),
];
