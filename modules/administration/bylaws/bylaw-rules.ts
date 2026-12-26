import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { formatAmount, trimToMinorUnit } from '@/lib/accounting/money';
import type { BylawLimitBreach, BylawParameters, BylawStatus, MemberType } from './bylaw-contract';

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

const LIMITED: ReadonlyMap<string, { label: string; unit: 'day' | 'month' }> = new Map([
  ['exit_notice_days', { label: 'Exit notice', unit: 'day' }],
  ['dormancy_months', { label: 'Dormant after', unit: 'month' }],
]);

/** `Exit notice: 90 days. The law allows at most 60 days.` A by-law not known here has no unit. */
export function describeBreach(breach: BylawLimitBreach): string {
  const known = LIMITED.get(breach.parameter);
  const count = (value: number) => (known ? plural(value, known.unit) : String(value));
  const bound = breach.limitKind === 'MAXIMUM' ? 'at most' : 'at least';
  const label = known?.label ?? humanizeEnum(breach.parameter);
  return `${label}: ${count(breach.stated)}. The law allows ${bound} ${count(breach.legalLimit)}.`;
}

export type BylawDecision = 'approve' | 'reject' | 'withdraw';

export interface BylawDecisionInput {
  status: BylawStatus;
  proposedBy: string;
  callerId: string;
  /** A value is looser than the law, so the platform refuses the approval. */
  beyondLaw: boolean;
  holder: PermissionHolder;
}

/**
 * The decisions a version's record offers the caller, and why the proposer is not offered them all.
 * Only a PENDING version has any: its proposer may withdraw it and never decides it, and a second
 * person approves or rejects it (ADR 0062 D6). One that goes beyond the law is only rejected or
 * withdrawn; the record's notice says why. The codes count tenant-wide only.
 */
export function openBylawDecisions({
  status,
  proposedBy,
  callerId,
  beyondLaw,
  holder,
}: BylawDecisionInput): {
  decisions: BylawDecision[];
  note: string | null;
} {
  if (status !== 'PENDING') return { decisions: [], note: null };
  const decides = canTenantWide(holder, 'bylaw.approve');
  if (proposedBy !== callerId) {
    if (!decides) return { decisions: [], note: null };
    return { decisions: beyondLaw ? ['reject'] : ['approve', 'reject'], note: null };
  }
  const withdraws = canTenantWide(holder, 'bylaw.propose');
  return {
    decisions: withdraws ? ['withdraw'] : [],
    note:
      withdraws || decides ? 'You proposed these by-laws, so someone else must decide them.' : null,
  };
}
