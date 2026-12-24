import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { formatAmount, trimToMinorUnit } from '@/lib/accounting/money';
import type { BylawParameters, BylawStatus, MemberType } from './bylaw-contract';

export const MEMBER_TYPE_LABELS: Record<MemberType, string> = {
  INDIVIDUAL: 'Individual',
  JOINT: 'Joint',
  GROUP: 'Group',
  CORPORATE: 'Corporate',
};

export function memberTypeNames(types: readonly MemberType[]): string {
  return types.map((type) => MEMBER_TYPE_LABELS[type]).join(', ');
}

/** `KES 500.00`: the fee in its currency's minor units, never rounded. */
export function formatFee(fee: BylawParameters['entranceFee']): string {
  return formatAmount(trimToMinorUnit(fee.amount, fee.currency), fee.currency, 'en-GB', 'code');
}

export function plural(count: number, unit: 'day' | 'month'): string {
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

export type BylawDecision = 'approve' | 'reject' | 'withdraw';

export interface BylawDecisionInput {
  status: BylawStatus;
  proposedBy: string;
  callerId: string;
  holder: PermissionHolder;
}

/**
 * The decisions a version's record offers the caller, and why the proposer is not offered them all.
 * Only a PENDING version has any: its proposer may withdraw it and never decides it, and a second
 * person approves or rejects it (ADR 0062 D6). The codes count tenant-wide only.
 */
export function openBylawDecisions({ status, proposedBy, callerId, holder }: BylawDecisionInput): {
  decisions: BylawDecision[];
  note: string | null;
} {
  if (status !== 'PENDING') return { decisions: [], note: null };
  const decides = canTenantWide(holder, 'bylaw.approve');
  if (proposedBy !== callerId) {
    return { decisions: decides ? ['approve', 'reject'] : [], note: null };
  }
  const withdraws = canTenantWide(holder, 'bylaw.propose');
  return {
    decisions: withdraws ? ['withdraw'] : [],
    note:
      withdraws || decides ? 'You proposed these by-laws, so someone else must decide them.' : null,
  };
}
