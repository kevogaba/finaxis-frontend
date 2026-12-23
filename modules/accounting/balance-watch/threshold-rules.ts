import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, canTenantWide, type PermissionHolder } from '@/auth/permissions';
import {
  absoluteAmount,
  compareAmounts,
  formatAmount,
  trimToMinorUnit,
  trimTrailingZeros,
} from '@/lib/accounting/money';
import { isSameUser } from '@/modules/administration/approvals/maker-checker';
import type { DecisionOffer } from '../exchange-rates/rate-rules';
import { BALANCE_WATCH_KINDS, labelFor } from '../reference-data';
import type { Threshold } from './threshold-contract';

export const THRESHOLDS_PATH = '/accounting/accounts/balance-watch';

/** Thresholds have no view code of their own: they are read with the chart's, tenant-wide. */
export const canReadThresholds = (holder: PermissionHolder) =>
  canTenantWide(holder, 'gl_account.view');
export const canProposeThresholds = (holder: PermissionHolder) =>
  canAllTenantWide(holder, withViews(['balance_watch_threshold.propose']));
export const canApproveThresholds = (holder: PermissionHolder) =>
  canAllTenantWide(holder, withViews(['balance_watch_threshold.approve']));

/** `Suspense threshold`. */
export const thresholdTitle = ({ watchKind }: Pick<Threshold, 'watchKind'>) =>
  `${labelFor(BALANCE_WATCH_KINDS, watchKind)} threshold`;

/** `KES 1,000.00`, or the bare number when the functional currency can't be read. */
export const thresholdText = (amount: string, currency: string | null) =>
  currency === null
    ? trimTrailingZeros(amount)
    : formatAmount(trimToMinorUnit(amount, currency), currency, undefined, 'code');

/** The approved thresholds; null when they couldn't be read. */
export type ApprovedThresholds = readonly Threshold[] | null;

/** The one in force for a kind: `null` for none, `undefined` when it is unknown. */
export const thresholdInForce = (approved: ApprovedThresholds, watchKind: string) =>
  approved === null
    ? undefined
    : (approved.find((candidate) => candidate.watchKind === watchKind) ?? null);

export type ThresholdDecision = 'approve' | 'reject' | 'withdraw';

/** A pending threshold takes a second person's approve or reject, and its proposer's withdraw. */
export function thresholdDecisionOffers(
  threshold: Pick<Threshold, 'status' | 'proposedBy'>,
  callerId: string,
  holder: PermissionHolder,
): DecisionOffer<ThresholdDecision>[] {
  if (threshold.status !== 'PENDING') return [];
  const isProposer = isSameUser(threshold.proposedBy, callerId);
  const reason = isProposer
    ? 'You proposed this threshold, so someone else must approve or reject it.'
    : null;
  return [
    ...(canApproveThresholds(holder)
      ? [
          { kind: 'approve' as const, reason },
          { kind: 'reject' as const, reason },
        ]
      : []),
    ...(isProposer && canProposeThresholds(holder)
      ? [{ kind: 'withdraw' as const, reason: null }]
      : []),
  ];
}

/** What approving does, and what it replaces. */
export function approveThresholdDescription(
  threshold: Threshold,
  approved: ApprovedThresholds,
  currency: string | null,
): string {
  const kind = labelFor(BALANCE_WATCH_KINDS, threshold.watchKind).toLowerCase();
  const inForce = thresholdInForce(approved, threshold.watchKind);
  const replaces =
    inForce === undefined
      ? ' It replaces the one in force, if there is one.'
      : inForce === null
        ? ''
        : ` It replaces the one in force, ${thresholdText(inForce.amount, currency)}.`;
  return `Accounts watched as ${kind} are then over the limit when their balance is more than ${thresholdText(threshold.amount, currency)}.${replaces}`;
}

/**
 * How a watched account's institution-wide balance compares: `over` is strictly greater, whichever
 * side the balance is on, as the platform's own check measures it.
 */
export function watchText(
  balanceSigned: string,
  watchKind: string,
  approved: ApprovedThresholds,
  currency: string,
): { over: boolean; text: string } {
  const kind = labelFor(BALANCE_WATCH_KINDS, watchKind).toLowerCase();
  const inForce = thresholdInForce(approved, watchKind);
  if (inForce === undefined) {
    return { over: false, text: `We couldn't read the ${kind} threshold.` };
  }
  if (inForce === null) {
    return { over: false, text: `No ${kind} threshold is in force, so nothing is checked.` };
  }
  const over = compareAmounts(absoluteAmount(balanceSigned), inForce.amount) === 1;
  const limit = thresholdText(inForce.amount, currency);
  return {
    over,
    text: over
      ? `Over the ${kind} threshold of ${limit}`
      : `Within the ${kind} threshold of ${limit}`,
  };
}
