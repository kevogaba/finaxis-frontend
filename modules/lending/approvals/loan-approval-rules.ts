import { approvalKinds, type ApprovalKind } from '@/lib/approval-kinds';
import { capitalPath } from '../capital/capital-rules';
import { insiderPath } from '../insiders/insider-rules';
import { policyPath } from '../policies/policy-rules';
import { rulesPath } from '../products/loan-product-rules';
import { WAIVER_KINDS } from '../waivers/waiver-contract';
import { WAIVER_APPROVE, WAIVER_LABELS, waiverPath } from '../waivers/waiver-rules';
import type { LoanApproval } from './loan-approval-contract';

export const LOAN_APPROVALS_PATH = '/loans/approvals';

type Waiting = Pick<LoanApproval, 'recordId' | 'parentId'>;

/** The kinds the platform lists (`LoanApprovalType`), in the order the filter shows them. What waits
 * to be decided on a loan is under Applications, and an offset is decided where its request is. */
export const LOAN_APPROVAL_KINDS = {
  WAIVER: {
    label: 'Waiver',
    code: WAIVER_APPROVE,
    href: ({ recordId }) => waiverPath(recordId),
  },
  PRODUCT_TERMS: {
    label: 'New rules for a product',
    code: 'loan_product.approve',
    tenantWide: true,
    href: ({ recordId, parentId }) => parentId && rulesPath(parentId, recordId),
  },
  APPROVAL_POLICY: {
    label: 'Approval rules',
    code: 'loan_policy.approve',
    tenantWide: true,
    href: ({ recordId }) => policyPath(recordId),
  },
  INSIDER: {
    label: 'New insider',
    code: 'loan_insider.approve',
    tenantWide: true,
    href: ({ recordId }) => insiderPath(recordId),
  },
  INSIDER_END: {
    label: 'End of an insider',
    code: 'loan_insider.approve',
    tenantWide: true,
    href: ({ recordId }) => insiderPath(recordId),
  },
  CORE_CAPITAL: {
    label: 'Core capital',
    code: 'core_capital.approve',
    tenantWide: true,
    href: ({ recordId }) => capitalPath(recordId),
  },
} as const satisfies Record<string, ApprovalKind<Waiting>>;

export type LoanApprovalKindId = keyof typeof LOAN_APPROVAL_KINDS;

const kinds = approvalKinds<LoanApprovalKindId, Waiting>(LOAN_APPROVAL_KINDS);
export const { decidable: decidableLoanKinds, branches: decidableLoanBranches } = kinds;

/** What a request is and where it is decided. A waiver says what of the loan it is about. */
export function describeLoanApproval(approval: Pick<LoanApproval, 'type' | 'kind'> & Waiting): {
  kind: string;
  href: string | null;
} {
  const described = kinds.describe(approval);
  const part = WAIVER_KINDS.find((kind) => kind === approval.kind);
  return part === undefined
    ? described
    : { ...described, kind: `${described.kind}: ${WAIVER_LABELS[part].toLowerCase()}` };
}
