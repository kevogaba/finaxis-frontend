import { canActAtBranch, type PermissionHolder } from '@/auth/permissions';
import {
  compareAmounts,
  currencyFractionDigits,
  isPositiveAmount,
  subtractAmounts,
} from '@/lib/accounting/money';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { proposalActs, type ProposalActs } from '@/modules/payments/proposal-acts';
import type { Loan } from '../loans/loan-contract';
import { loanPath } from '../loans/loan-rules';
import { formatMoney } from '../products/loan-product-rules';
import { WAIVER_KINDS, type Waiver, type WaiverKind } from './waiver-contract';

export const WAIVERS_API = '/api/v1/loan-waivers';
export const waiverPath = (waiverId: string) => `/loans/waivers/${waiverId}`;
export const waiversPath = (loanId: string) => `${loanPath(loanId)}/waivers`;
export const askWaiverPath = (loanId: string) => `${loanPath(loanId)}/waive`;

export const WAIVER_REQUEST = 'loan_waiver.request';
export const WAIVER_APPROVE = 'loan_waiver.approve';
export const asksWaiversAt = (holder: PermissionHolder, branchId: string): boolean =>
  canActAtBranch(holder, WAIVER_REQUEST, branchId);

export const WAIVER_LABELS: Record<WaiverKind, string> = {
  PENALTY_WAIVER: 'Penalties',
  INTEREST_WAIVER: 'Interest',
  FEE_WAIVER: 'Fees',
};
const PARTS = {
  PENALTY_WAIVER: 'penalty',
  INTEREST_WAIVER: 'interest',
  FEE_WAIVER: 'fees',
} as const satisfies Record<WaiverKind, keyof Loan['owed']>;

/** Only whole cents can be waived, and interest is earned to six decimals. The rest is cut off. */
function wholeCents(amount: string, currencyCode: string): string {
  const [whole = '0', decimals = ''] = amount.split('.');
  const digits = currencyFractionDigits(currencyCode);
  return digits === 0 ? whole : `${whole}.${decimals.slice(0, digits).padEnd(digits, '0')}`;
}

/** What is owed of the part now. Of the fees, insurance can't be waived, and the platform doesn't say
 * how much of them it is (LG-13). */
export const owedOf = (kind: WaiverKind, { owed, currencyCode }: Loan): string =>
  wholeCents(owed[PARTS[kind]], currencyCode);

/** The parts that somebody can ask to waive: something is owed, and no request about it waits. */
export const waivableKinds = (loan: Loan, waiting: readonly WaiverKind[]): WaiverKind[] =>
  WAIVER_KINDS.filter((kind) => isPositiveAmount(owedOf(kind, loan)) && !waiting.includes(kind));

/** Nothing is left to take off: the part was paid, or waived, since somebody asked. */
export const isTooMuch = (waiver: Waiver, loan: Loan): boolean =>
  compareAmounts(waiver.amount, owedOf(waiver.kind, loan)) > 0;

/** What an approver reads first: what is owed, what goes and what stays. */
export function effectItems(waiver: Waiver, loan: Loan) {
  const owed = owedOf(waiver.kind, loan);
  const money = (amount: string) => formatMoney(amount, waiver.currencyCode);
  const part = WAIVER_LABELS[waiver.kind];
  return [
    { label: `${part} owed now`, value: money(owed) },
    { label: 'To be waived', value: money(waiver.amount) },
    {
      label: `${part} left to pay`,
      value: isTooMuch(waiver, loan) ? '—' : money(subtractAmounts(owed, waiver.amount)),
    },
  ];
}

interface Where {
  /** The branch selected now, `null` at All branches. */
  selectedBranchId: string | null;
  /** The name of the loan's branch. */
  branchName: string;
}

/** What this person can do to a waiver that waits. Approving posts to the ledger, so it needs the
 * loan's branch selected. */
export function waiverActs(
  waiver: Waiver,
  callerId: string,
  holder: PermissionHolder,
  secondPerson: SwitchState,
  { selectedBranchId, branchName }: Where,
): ProposalActs {
  if (waiver.status !== 'PENDING') return { acts: [] };
  const found = proposalActs({
    proposedBy: waiver.proposedBy,
    callerId,
    decides: canActAtBranch(holder, WAIVER_APPROVE, waiver.branchId),
    proposes: asksWaiversAt(holder, waiver.branchId),
    secondPerson,
    subject: 'this waiver',
  });
  if (!found.acts.includes('approve') || selectedBranchId === waiver.branchId) return found;
  return {
    acts: found.acts.filter((act) => act !== 'approve'),
    note: `To approve it, select ${branchName} at the top of the page.`,
  };
}
