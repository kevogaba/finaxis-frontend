import {
  actorRef,
  PLATFORM_ORGANISATION_ID,
  requireContext,
  requirePermission,
  requirePlatformContext,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { instantKey, pageOf, problem, ProblemError, sendJson } from '../http.mts';
import { wireOfIso } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route } from '../router.mts';
import type { RunState } from '../state.mts';
import { mappingSetsOf } from './account-mappings.mts';
import { itemsOf as appropriationsOf } from './appropriations.mts';
import { CHART_TEMPLATE } from './chart-templates.mts';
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
  id: string;
  /** What the platform calls the record: never an amount. */
  label: string;
  status: string;
  /** Who made it, and who last submitted it. */
  makers: readonly (string | null | undefined)[];
  submittedAt: string;
  /** The period of a close request, the rule of a version. */
  parentId?: string;
  branchId?: string | null;
}

interface SubmittedRecord {
  id: string;
  status: string;
  createdBy?: string;
  submittedBy?: string | null;
  submittedAt?: string | null;
  updatedAt?: string;
}
/** A record without its own submission time answers its last change, the submission itself. */
const submitted = (row: SubmittedRecord, label: string): Awaiting => ({
  id: row.id,
  label,
  status: row.status,
  makers: [row.createdBy, row.submittedBy],
  submittedAt: row.submittedAt ?? row.updatedAt ?? '2026-09-01T06:00:00Z',
});
const proposed = (
  row: { id: string; status: string; proposedBy: string; proposedAt: string },
  label: string,
): Awaiting => ({
  id: row.id,
  label,
  status: row.status,
  makers: [row.proposedBy],
  submittedAt: row.proposedAt,
});

function closeRequestsOf(state: RunState): Awaiting[] {
  const { requests, periods, years } = calendarOf(state);
  return requests.map((row) => {
    const period = periods.find(({ id }) => id === row.fiscalPeriodId);
    const year = years.find(({ id }) => id === period?.fiscalYearId);
    return {
      id: row.id,
      label: `${year?.code ?? ''} ${period?.name ?? ''}`,
      status: row.status,
      makers: [row.requestedBy],
      submittedAt: row.requestedAt,
      parentId: row.fiscalPeriodId,
    };
  });
}

function ruleVersionsOf(state: RunState): Awaiting[] {
  const { rules, versions } = rulesOf(state);
  return versions.map((row) => ({
    ...submitted(row, `${rules.find(({ id }) => id === row.ruleId)?.code ?? ''} v${row.number}`),
    parentId: row.ruleId,
  }));
}

/** `AccountingApprovalType`: each type's approve code and the run's records of it. */
const ACCOUNTING_APPROVALS: readonly [
  type: string,
  code: string,
  records: (state: RunState) => Awaiting[],
][] = [
  [
    'GL_ACCOUNT',
    'gl_account.approve',
    (state) => chartOf(state).map((row) => submitted(row, `${row.code} ${row.name}`)),
  ],
  [
    'MANUAL_JOURNAL',
    'journal.approve',
    (state) =>
      journalsOf(state).map((row) => ({ ...submitted(row, row.title), branchId: row.branchId })),
  ],
  ['FISCAL_PERIOD_CLOSE', 'fiscal_period.close', closeRequestsOf],
  ['POSTING_RULE_VERSION', 'posting_rule.approve', ruleVersionsOf],
  [
    'EXCHANGE_RATE',
    'exchange_rate.approve',
    (state) =>
      (state.exchangeRates ?? []).map((row) =>
        proposed(row, `${row.currencyCode} ${row.rateType} ${wireOfIso(row.rateDate)}`),
      ),
  ],
  [
    'EXCHANGE_RATE_TOLERANCE',
    'exchange_rate_tolerance.approve',
    (state) =>
      (state.exchangeRateTolerances ?? []).map((row) =>
        proposed(row, row.currencyCode ?? 'Default'),
      ),
  ],
  [
    'ACCOUNT_MAPPING_SET',
    'account_mapping.approve',
    (state) => mappingSetsOf(state).map((row) => submitted(row, `${row.code} ${row.name}`)),
  ],
  [
    'OPENING_BALANCE',
    'opening_balance.approve',
    (state) => openingBatchesOf(state).map((row) => submitted(row, wireOfIso(row.openingDate))),
  ],
  [
    'CHART_TEMPLATE_ADOPTION',
    'chart_template.approve',
    (state) =>
      (state.chartTemplates?.adoptions ?? []).map((row) =>
        submitted(
          { ...row, submittedAt: row.createdAt },
          `${CHART_TEMPLATE.code} v${CHART_TEMPLATE.version_number}`,
        ),
      ),
  ],
  [
    'SURPLUS_APPROPRIATION',
    'appropriation.approve',
    (state) => appropriationsOf(state).map((row) => submitted(row, wireOfIso(row.yearEndDate))),
  ],
  [
    'BALANCE_WATCH_THRESHOLD',
    'balance_watch_threshold.approve',
    (state) =>
      (state.balanceWatchThresholds ?? []).map((row) =>
        proposed(row, row.watchKind === 'SUSPENSE' ? 'Suspense' : 'Clearing'),
      ),
  ],
];

/** The types the caller may approve (`AccountingApprovalQueryService.held`), or the first type's
 * named 403 when there is none. */
function heldApprovals(access: AccessContext) {
  const held = ACCOUNTING_APPROVALS.filter(
    ([, code]) =>
      refusal(() => {
        requirePermission(access, code);
      }) === null,
  );
  if (held.length === 0) requirePermission(access, 'gl_account.approve');
  return held;
}

/** The records of a type that wait for someone other than their maker and their last submitter. */
const waitingFor = (access: AccessContext, records: (state: RunState) => Awaiting[]) =>
  records(access.state).filter(
    ({ status, makers }) =>
      (status === 'PENDING_APPROVAL' || status === 'PENDING') &&
      !makers.includes(access.claims.userId),
  );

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
    const byType = Object.fromEntries(
      heldApprovals(access).map(([type, , records]) => [type, waitingFor(access, records).length]),
    );
    sendJson(context.res, 200, {
      total: Object.values(byType).reduce((sum, value) => sum + value, 0),
      by_type: byType,
    });
  }),

  // AccountingApprovalController + AccountingApprovalQueryService.list: the oldest first.
  route('GET', '/api/v1/accounting/approvals', (context) => {
    const access = requireContext(context);
    requireTenantContext(access);
    const wanted = context.query.get('type');
    const asked = ACCOUNTING_APPROVALS.filter(([type]) => type === wanted);
    if (wanted !== null && asked.length === 0) {
      throw problem(400, 'invalid_parameter', 'Invalid type.');
    }
    asked.forEach(([, code]) => {
      requirePermission(access, code);
    });
    const rows = (wanted === null ? heldApprovals(access) : asked)
      .flatMap(([type, , records]) => waitingFor(access, records).map((row) => ({ type, row })))
      .sort(
        (a, b) =>
          instantKey(a.row.submittedAt).localeCompare(instantKey(b.row.submittedAt)) ||
          a.type.localeCompare(b.type) ||
          a.row.id.localeCompare(b.row.id),
      );
    const { items, page } = pageOf(rows, context.query);
    sendJson(context.res, 200, {
      items: items.map(({ type, row }) => ({
        type,
        record_id: row.id,
        parent_record_id: row.parentId ?? null,
        label: row.label,
        submitted_by: actorRef(
          access,
          access.organisation.id,
          row.makers.findLast((maker) => typeof maker === 'string') ?? undefined,
        ),
        submitted_at: row.submittedAt,
        branch_id: row.branchId ?? null,
      })),
      page,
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
