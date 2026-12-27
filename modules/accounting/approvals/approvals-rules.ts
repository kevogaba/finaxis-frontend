import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import type { PendingApproval } from './approvals-contract';

type Pending = Pick<PendingApproval, 'recordId' | 'parentId'>;

interface ApprovalKind {
  label: string;
  /** What approves it, checked tenant-wide with its views, as the platform does. */
  code: string;
  /** The record the decision is taken on. */
  href: (approval: Pending) => string;
}

/** The kinds the platform lists (`AccountingApprovalType`), in the order the filter shows them. */
export const APPROVAL_KINDS = {
  MANUAL_JOURNAL: {
    label: 'Manual journal',
    code: 'journal.approve',
    href: ({ recordId }) => `/accounting/manual-journals/${recordId}`,
  },
  GL_ACCOUNT: {
    label: 'Account',
    code: 'gl_account.approve',
    href: ({ recordId }) => `/accounting/accounts/${recordId}`,
  },
  FISCAL_PERIOD_CLOSE: {
    label: 'Period close',
    code: 'fiscal_period.close',
    // The record is the request, which is decided on its period.
    href: ({ parentId }) =>
      parentId === null ? '/accounting/fiscal' : `/accounting/fiscal/periods/${parentId}`,
  },
  OPENING_BALANCE: {
    label: 'Opening balances',
    code: 'opening_balance.approve',
    href: ({ recordId }) => `/accounting/opening-balances/${recordId}`,
  },
  SURPLUS_APPROPRIATION: {
    label: 'Surplus appropriation',
    code: 'appropriation.approve',
    href: ({ recordId }) => `/accounting/appropriations/${recordId}`,
  },
  POSTING_RULE_VERSION: {
    label: 'Posting rule version',
    code: 'posting_rule.approve',
    href: ({ recordId, parentId }) =>
      parentId === null
        ? '/accounting/posting-rules'
        : `/accounting/posting-rules/${parentId}/versions/${recordId}`,
  },
  ACCOUNT_MAPPING_SET: {
    label: 'Mapping set',
    code: 'account_mapping.approve',
    href: ({ recordId }) => `/accounting/mapping-sets/${recordId}`,
  },
  CHART_TEMPLATE_ADOPTION: {
    label: 'Chart template',
    code: 'chart_template.approve',
    href: ({ recordId }) => `/accounting/accounts/templates/requests/${recordId}`,
  },
  EXCHANGE_RATE: {
    label: 'Exchange rate',
    code: 'exchange_rate.approve',
    href: ({ recordId }) => `/accounting/exchange-rates/${recordId}`,
  },
  EXCHANGE_RATE_TOLERANCE: {
    label: 'Exchange rate tolerance',
    code: 'exchange_rate_tolerance.approve',
    href: ({ recordId }) => `/accounting/exchange-rates/tolerances/${recordId}`,
  },
  BALANCE_WATCH_THRESHOLD: {
    label: 'Balance watch threshold',
    code: 'balance_watch_threshold.approve',
    href: ({ recordId }) => `/accounting/accounts/balance-watch/${recordId}`,
  },
} as const satisfies Record<string, ApprovalKind>;

export type ApprovalKindId = keyof typeof APPROVAL_KINDS;

const KIND_IDS = Object.keys(APPROVAL_KINDS) as ApprovalKindId[];

/** The kinds the holder may approve: the platform lists those and refuses to filter by another. */
export const approvableKinds = (holder: PermissionHolder): ApprovalKindId[] =>
  KIND_IDS.filter((id) => canAllTenantWide(holder, withViews([APPROVAL_KINDS[id].code])));

/** The name of a kind, and where it is decided. A kind this version doesn't know has no page yet. */
export function describeApproval(approval: Pick<PendingApproval, 'type'> & Pending): {
  kind: string;
  href: string | null;
} {
  const id = KIND_IDS.find((known) => known === approval.type);
  if (id === undefined) return { kind: 'Other', href: null };
  const kind: ApprovalKind = APPROVAL_KINDS[id];
  return { kind: kind.label, href: kind.href(approval) };
}

/**
 * The per-row hint on the approvals list (R4): a journal that names a branch other than the
 * session's cannot be approved here, so the row says which branch to select. Journals with no
 * branch, or the selected branch's, get no hint.
 */
export function approvalBranchHint(
  journalBranchId: string | null,
  selectedBranchId: string | null,
  branchName: string,
): string | undefined {
  if (journalBranchId === null || journalBranchId === selectedBranchId) return undefined;
  return `Select ${branchName} to approve.`;
}
