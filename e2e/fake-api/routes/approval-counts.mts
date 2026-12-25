import {
  PLATFORM_ORGANISATION_ID,
  requireContext,
  requirePermission,
  requirePlatformContext,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { problem, ProblemError, sendJson } from '../http.mts';
import { route } from '../router.mts';
import type { Route } from '../router.mts';
import type { RunState } from '../state.mts';
import { mappingSetsOf } from './account-mappings.mts';
import { itemsOf as appropriationsOf } from './appropriations.mts';
import { calendarOf } from './fiscal-calendar.mts';
import { chartOf } from './gl-accounts.mts';
import { journalsOf } from './manual-journals.mts';
import { batchesOf as openingBatchesOf } from './opening-balances.mts';
import { rulesOf } from './posting-rules.mts';
import { makerCheckerRequired } from './settings.mts';

/** Method security's refusal (`ApiExceptionHandler.accessDenied`): the endpoint's `@PreAuthorize`
 * reads the selected context's authorities, before the controller asks for its caller. */
function preAuthorize(access: AccessContext, codes: readonly string[]): void {
  if (!codes.some((code) => access.permissions.has(code))) {
    throw problem(403, 'forbidden', 'You are not permitted to perform this action.');
  }
}

/** `ApprovalCountQueryService.holding`: the named refusal a check raised, or null when it passed. */
function refusal(check: () => void): ProblemError | null {
  try {
    check();
    return null;
  } catch (error) {
    if (error instanceof ProblemError) return error;
    throw error;
  }
}

interface Awaiting {
  status: string;
  /** Who made it, and who last submitted it. */
  makers: readonly (string | null | undefined)[];
}

interface SubmittedRecord {
  status: string;
  createdBy?: string;
  submittedBy?: string | null;
}
const submitted = ({ status, createdBy, submittedBy }: SubmittedRecord): Awaiting => ({
  status,
  makers: [createdBy, submittedBy],
});
const proposed = (row: { status: string; proposedBy: string }): Awaiting => ({
  status: row.status,
  makers: [row.proposedBy],
});

/** `AccountingApprovalType`: each type's approve code and the run's records of it. */
const ACCOUNTING_APPROVALS: readonly [
  type: string,
  code: string,
  records: (state: RunState) => Awaiting[],
][] = [
  ['GL_ACCOUNT', 'gl_account.approve', (state) => chartOf(state).map(submitted)],
  ['MANUAL_JOURNAL', 'journal.approve', (state) => journalsOf(state).map(submitted)],
  [
    'FISCAL_PERIOD_CLOSE',
    'fiscal_period.close',
    (state) =>
      calendarOf(state).requests.map((row) => ({ status: row.status, makers: [row.requestedBy] })),
  ],
  [
    'POSTING_RULE_VERSION',
    'posting_rule.approve',
    (state) => rulesOf(state).versions.map(submitted),
  ],
  ['EXCHANGE_RATE', 'exchange_rate.approve', (state) => (state.exchangeRates ?? []).map(proposed)],
  [
    'EXCHANGE_RATE_TOLERANCE',
    'exchange_rate_tolerance.approve',
    (state) => (state.exchangeRateTolerances ?? []).map(proposed),
  ],
  [
    'ACCOUNT_MAPPING_SET',
    'account_mapping.approve',
    (state) => mappingSetsOf(state).map(submitted),
  ],
  ['OPENING_BALANCE', 'opening_balance.approve', (state) => openingBatchesOf(state).map(submitted)],
  [
    'CHART_TEMPLATE_ADOPTION',
    'chart_template.approve',
    (state) => (state.chartTemplates?.adoptions ?? []).map(submitted),
  ],
  [
    'SURPLUS_APPROPRIATION',
    'appropriation.approve',
    (state) => appropriationsOf(state).map(submitted),
  ],
  [
    'BALANCE_WATCH_THRESHOLD',
    'balance_watch_threshold.approve',
    (state) => (state.balanceWatchThresholds ?? []).map(proposed),
  ],
];

/** Pending approval counts (BG-22, platform #169, ADR 0038): one count per kind, never an inbox. */
export const approvalCountRoutes: Route[] = [
  // ApprovalCountController + ApprovalCountQueryService.tenantPendingCounts.
  route('GET', '/api/v1/tenant/approvals/pending-count', (context) => {
    const access = requireContext(context);
    preAuthorize(access, ['user.approve', 'branch.approve']);
    requireTenantContext(access);
    // Each kind needs its approve code and that code's views tenant-wide: `user.approve` through
    // requireTenantPermission, `branch.approve` through mutationBranchVisibility, which must be
    // AllBranches (a branch-scoped holder is refused as one who holds it nowhere).
    const users = refusal(() => {
      requirePermission(access, 'user.approve');
    });
    const branches = refusal(() => {
      requirePermission(access, 'branch.approve');
    });
    // A caller who may approve neither gets the first resource's named 403.
    if (users && branches) throw users;
    const { state } = access;
    const organisationId = access.organisation.id;
    const me = access.claims.userId;
    // The maker-checker rule would refuse the caller's own, unless the tenant switched it off; an
    // unknown maker (`created_by IS DISTINCT FROM`) is counted. Identities still provisioning are
    // PENDING_APPROVAL memberships too, so they are counted.
    const excludeOwnInvites = makerCheckerRequired(
      state,
      organisationId,
      'require_maker_checker_for_user_invites',
    );
    const excludeOwnBranches = makerCheckerRequired(
      state,
      organisationId,
      'require_maker_checker_for_branch_creation',
    );
    // `@JsonInclude(NON_NULL)`: a kind the caller can't approve has no key at all.
    sendJson(context.res, 200, {
      ...(users
        ? {}
        : {
            memberships: state.memberships.filter(
              (row) =>
                row.organisationId === organisationId &&
                row.status === 'PENDING_APPROVAL' &&
                !(excludeOwnInvites && row.invitedBy === me),
            ).length,
          }),
      ...(branches
        ? {}
        : {
            branches: state.branches.filter(
              (row) =>
                row.organisationId === organisationId &&
                row.status === 'PENDING_APPROVAL' &&
                !(excludeOwnBranches && row.draftedBy === me),
            ).length,
          }),
    });
  }),

  // AccountingApprovalController + AccountingApprovalQueryService.pendingCounts (ADR 0038, amended).
  route('GET', '/api/v1/accounting/approvals/pending-count', (context) => {
    const access = requireContext(context);
    requireTenantContext(access);
    const held = ACCOUNTING_APPROVALS.filter(
      ([, code]) =>
        refusal(() => {
          requirePermission(access, code);
        }) === null,
    );
    // A caller who may approve none gets the first type's named 403.
    if (held.length === 0) requirePermission(access, 'gl_account.approve');
    const me = access.claims.userId;
    const byType = Object.fromEntries(
      held.map(([type, , records]) => [
        type,
        records(access.state).filter(
          ({ status, makers }) =>
            (status === 'PENDING_APPROVAL' || status === 'PENDING') && !makers.includes(me),
        ).length,
      ]),
    );
    sendJson(context.res, 200, {
      total: Object.values(byType).reduce((sum, value) => sum + value, 0),
      by_type: byType,
    });
  }),

  // PlatformApprovalCountController + ApprovalCountQueryService.platformPendingCounts.
  route('GET', '/api/v1/platform/approvals/pending-count', (context) => {
    const access = requireContext(context);
    preAuthorize(access, ['tenant.approve']);
    requirePlatformContext(access);
    requirePermission(access, 'tenant.approve');
    const me = access.claims.userId;
    // The platform checker is never relaxed: a tenant the caller requested or last submitted is
    // always left out, and so is the platform organisation.
    sendJson(context.res, 200, {
      tenants: access.state.organisations.filter(
        (tenant) =>
          tenant.status === 'PENDING_APPROVAL' &&
          tenant.id !== PLATFORM_ORGANISATION_ID &&
          tenant.createdBy !== me &&
          tenant.submittedBy !== me,
      ).length,
    });
  }),
];
