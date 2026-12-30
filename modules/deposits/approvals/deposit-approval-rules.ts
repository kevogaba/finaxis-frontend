import { approvalKinds, type ApprovalKind } from '@/lib/approval-kinds';
import { familyInfo, type DepositFamily } from '../families';
import { declarationPath, INTEREST_APPROVE } from '../interest/interest-rules';
import { rulesPath } from '../products/deposit-product-rules';
import { REQUEST_KINDS } from '../requests/deposit-request-contract';
import { REQUEST_WORDS, requestPath } from '../requests/deposit-request-rules';
import { casePath, UNCLAIMED_APPROVE } from '../unclaimed/unclaimed-rules';
import type { DepositApproval } from './deposit-approval-contract';

export const DEPOSIT_APPROVALS_PATH = '/deposits/approvals';

type Waiting = Pick<DepositApproval, 'recordId' | 'parentId'>;

const rulesHref =
  (family: DepositFamily) =>
  ({ recordId, parentId }: Waiting) =>
    parentId && rulesPath(family, parentId, recordId);

/** The kinds the platform lists (`DepositApprovalType`), in the order the filter shows them. */
export const DEPOSIT_APPROVAL_KINDS = {
  SAVINGS_ACCOUNT_REQUEST: {
    label: 'About a savings account',
    code: familyInfo('savings').accountApprove,
    href: ({ recordId }) => requestPath('savings', recordId),
  },
  BOSA_ACCOUNT_REQUEST: {
    label: 'About a member deposit account',
    code: familyInfo('bosa').accountApprove,
    href: ({ recordId }) => requestPath('bosa', recordId),
  },
  SAVINGS_PRODUCT_TERMS: {
    label: 'New rules for savings',
    code: familyInfo('savings').productApprove,
    tenantWide: true,
    href: rulesHref('savings'),
  },
  BOSA_PRODUCT_TERMS: {
    label: 'New rules for member deposits',
    code: familyInfo('bosa').productApprove,
    tenantWide: true,
    href: rulesHref('bosa'),
  },
  BOSA_INTEREST: {
    label: 'Yearly interest',
    code: INTEREST_APPROVE,
    tenantWide: true,
    href: ({ recordId }) => declarationPath(recordId),
  },
  UNCLAIMED_SAVINGS: {
    label: 'Unclaimed savings',
    code: UNCLAIMED_APPROVE,
    href: ({ recordId }) => casePath(recordId),
  },
} as const satisfies Record<string, ApprovalKind<Waiting>>;

export type DepositApprovalKindId = keyof typeof DEPOSIT_APPROVAL_KINDS;

const kinds = approvalKinds<DepositApprovalKindId, Waiting>(DEPOSIT_APPROVAL_KINDS);
export const { decidable: decidableDepositKinds, branches: decidableDepositBranches } = kinds;

/** What a request is and where it is decided. One about an account says what is asked of it. */
export function describeDepositApproval(
  approval: Pick<DepositApproval, 'type' | 'kind'> & Waiting,
): { kind: string; href: string | null } {
  const described = kinds.describe(approval);
  const asked = REQUEST_KINDS.find((kind) => kind === approval.kind);
  return asked === undefined ? described : { ...described, kind: REQUEST_WORDS[asked].label };
}
