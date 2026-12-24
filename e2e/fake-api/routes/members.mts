import { branchVisibility, canSee, requireContext, requireTenantContext } from '../access.mts';
import type { AccessContext, BranchVisibility } from '../access.mts';
import { pageOf, problem, sendJson } from '../http.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeMember } from '../state.mts';
import { UUID_PATTERN } from './business-calendar.mts';

/**
 * The society's members (platform #532, V76, `MemberController`). Mirrors the platform's answers and
 * check order: the query's shape, the tenant context, where `member.view` is held, then the page.
 */

const VIEW = 'member.view';
const PATH = '/api/v1/members';
const STATUSES: readonly FakeMember['status'][] = [
  'DRAFT',
  'SUBMITTED',
  'UNDER_REVIEW',
  'APPROVED',
  'ACTIVE',
  'DORMANT',
  'SUSPENDED',
  'EXITING',
  'EXITED',
  'REJECTED',
  'WITHDRAWN',
];

function requireView(access: AccessContext): BranchVisibility {
  requireTenantContext(access);
  const visibility = branchVisibility(access, VIEW);
  if (visibility !== 'all' && visibility.size === 0) {
    throw problem(403, 'forbidden', `Missing permission: ${VIEW}.`);
  }
  return visibility;
}

/** `MemberSummaryResponse`: no identifier and no date of birth, ever. */
function wireSummary(member: FakeMember) {
  return {
    id: member.id,
    member_number: member.memberNumber,
    member_type: member.memberType,
    status: member.status,
    home_branch_id: member.homeBranchId,
    display_name: member.displayName,
    row_version: member.rowVersion,
  };
}

/** By name, case ignored, then id: the platform's one order. */
const byName = (a: FakeMember, b: FakeMember) =>
  a.displayName.toLowerCase().localeCompare(b.displayName.toLowerCase()) ||
  a.id.localeCompare(b.id);

const invalidParameter = (name: string) =>
  problem(400, 'invalid_parameter', `Invalid value for parameter '${name}'.`);

function list(context: RouteContext): void {
  const access = requireContext(context);
  const query = context.query;
  const status = query.get('status');
  const branchId = query.get('branch_id');
  if (branchId !== null && !UUID_PATTERN.test(branchId)) throw invalidParameter('branch_id');
  if (status !== null && !STATUSES.some((known) => known === status)) {
    throw invalidParameter('status');
  }
  const visibility = requireView(access);
  // A branch the caller may not see is refused, an unknown one included, never an empty page.
  if (branchId !== null && !canSee(visibility, branchId)) {
    throw problem(403, 'forbidden', 'You are not permitted to perform this action.');
  }
  const rows = (context.state.members ?? [])
    .filter(
      (member) =>
        member.organisationId === access.organisation.id &&
        canSee(visibility, member.homeBranchId) &&
        (branchId === null || member.homeBranchId === branchId) &&
        (status === null || member.status === status),
    )
    .sort(byName);
  const page = pageOf(rows, query);
  sendJson(context.res, 200, { ...page, items: page.items.map(wireSummary) });
}

export const memberRoutes: Route[] = [route('GET', PATH, list)];
