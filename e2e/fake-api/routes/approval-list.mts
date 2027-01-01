import {
  branchVisibility,
  canSee,
  mutationVisibility,
  requireContext,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { pageOf, problem, ProblemError, sendJson, UUID } from '../http.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import { invalidParameter } from './members.mts';

/** The one list of what waits for a decision that deposits and lending each have
 * (`DepositApprovalController`, `LoanApprovalController`): the oldest first, without the caller's own. */

interface Waiting {
  id: string;
  by: string;
  at: string;
  label: string | null;
  parent: string;
  kind?: string;
  member?: string;
  branch?: string;
  amount?: string | null;
}
export interface ApprovalKind {
  type: string;
  code: string;
  tenantWide?: true;
  waiting: (context: RouteContext, access: AccessContext) => Waiting[];
}

/** Where the caller may decide it, or null when nowhere. */
function decides(access: AccessContext, { code, tenantWide }: ApprovalKind) {
  // A code held nowhere is no error here: the kind is only absent.
  const held = branchVisibility(access, code);
  if (held !== 'all' && held.size === 0) return null;
  try {
    const visibility = mutationVisibility(access, code);
    return visibility === 'all' || (!tenantWide && visibility.size > 0) ? visibility : null;
  } catch (error) {
    if (error instanceof ProblemError) return null;
    throw error;
  }
}

/** What waits for the caller, by kind; their own requests only when they ask for those. */
function waitingFor(context: RouteContext, kinds: readonly ApprovalKind[]) {
  const access = requireContext(context);
  requireTenantContext(access);
  const own = context.query.get('own') ?? 'false';
  if (own !== 'true' && own !== 'false') throw invalidParameter('own');
  const held = kinds.flatMap((kind) => {
    const visibility = decides(access, kind);
    if (visibility === null) return [];
    const rows = kind
      .waiting(context, access)
      .filter(({ by }) => (by === access.claims.userId) === (own === 'true'))
      .filter(({ branch }) => branch === undefined || canSee(visibility, branch))
      .map((row) => ({ type: kind.type, ...row }));
    return [{ kind, rows }];
  });
  if (held.length === 0) throw missing(kinds[0]?.code ?? '');
  return held;
}
const missing = (code: string) => problem(403, 'forbidden', `Missing permission: ${code}.`);

const approvals =
  (kinds: readonly ApprovalKind[]) =>
  (context: RouteContext): void => {
    const { query, res } = context;
    const held = waitingFor(context, kinds);
    const type = query.get('type');
    const branchId = query.get('branch_id');
    const asked = kinds.find((kind) => kind.type === type);
    if (type !== null && !asked) throw invalidParameter('type');
    if (branchId !== null && !UUID.test(branchId)) throw invalidParameter('branch_id');
    if (asked && !held.some(({ kind }) => kind === asked)) throw missing(asked.code);
    const rows = held
      .flatMap((each) => each.rows)
      .filter((row) => type === null || row.type === type)
      .filter(({ branch }) => branchId === null || branch === branchId)
      .sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
    const wireRow = (row: (typeof rows)[number]) => ({
      ...{ type: row.type, record_id: row.id, parent_record_id: row.parent, label: row.label },
      ...{ kind: row.kind ?? null, member_id: row.member ?? null, branch_id: row.branch ?? null },
      ...{ amount: row.amount ?? null, currency_code: 'KES' },
      ...{ requested_by: row.by, requested_at: row.at },
    });
    sendJson(res, 200, pageOf(rows.map(wireRow), query));
  };

const counts =
  (kinds: readonly ApprovalKind[]) =>
  (context: RouteContext): void => {
    const held = waitingFor(context, kinds);
    sendJson(context.res, 200, {
      total: held.reduce((sum, { rows }) => sum + rows.length, 0),
      by_type: Object.fromEntries(held.map(({ kind, rows }) => [kind.type, rows.length])),
    });
  };

export const approvalRoutes = (path: string, kinds: readonly ApprovalKind[]): Route[] => [
  route('GET', path, approvals(kinds)),
  route('GET', `${path}/pending-count`, counts(kinds)),
];
