import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import { basisPointsAsPercent } from '@/lib/accounting/money';
import { isSameUser } from '@/modules/administration/approvals/maker-checker';
import { pendingDecisions, RATES_PATH, type OpenDecisions, type RateDecision } from './rate-rules';
import type { Tolerance } from './tolerance-contract';

export const TOLERANCES_PATH = `${RATES_PATH}/tolerances`;

// Viewing needs `exchange_rate.view` (`canReadRates`): tolerances have no view code of their own.
export const canProposeTolerances = (holder: PermissionHolder) =>
  canAllTenantWide(holder, withViews(['exchange_rate_tolerance.propose']));
export const canApproveTolerances = (holder: PermissionHolder) =>
  canAllTenantWide(holder, withViews(['exchange_rate_tolerance.approve']));

type Scope = Pick<Tolerance, 'currencyCode'>;

/** `Default tolerance`, or `USD tolerance`. */
export const toleranceTitle = ({ currencyCode }: Scope) => `${currencyCode ?? 'Default'} tolerance`;

/** `0.5% (50 basis points)`. */
export function bandText({ bandBps }: Pick<Tolerance, 'bandBps'>): string {
  return `${basisPointsAsPercent(String(bandBps))}% (${bandBps} basis ${bandBps === 1 ? 'point' : 'points'})`;
}

/** How old the approved rate may be. */
export function ageText({ maxRateAgeDays }: Pick<Tolerance, 'maxRateAgeDays'>): string {
  if (maxRateAgeDays === 0) return 'Same day only';
  return `Up to ${maxRateAgeDays} ${maxRateAgeDays === 1 ? 'day' : 'days'} old`;
}

/** Every approved tolerance; `known: false` when they couldn't all be read. */
export type ApprovedTolerances =
  { known: true; tolerances: readonly Tolerance[] } | { known: false };

/** The band and the age in one phrase, for a sentence. */
const termsText = (tolerance: Pick<Tolerance, 'bandBps' | 'maxRateAgeDays'>) =>
  tolerance.maxRateAgeDays === 0
    ? `${bandText(tolerance)} of an approved rate for the same day`
    : `${bandText(tolerance)} of an approved rate ${ageText(tolerance).toLowerCase()}`;

/** The tolerance in force for the same scope: `null` for none, `undefined` when it is unknown. */
export function toleranceInForce(
  approved: ApprovedTolerances,
  { currencyCode }: Scope,
): Tolerance | null | undefined {
  if (!approved.known) return undefined;
  return approved.tolerances.find((candidate) => candidate.currencyCode === currencyCode) ?? null;
}

export type ToleranceDecision = RateDecision | 'retire';

/**
 * The decisions open on a tolerance. A pending one takes a second person's approve or reject and its
 * proposer's withdraw; an approved one can be retired. Whoever approved the tolerance in force can
 * neither retire it nor approve what replaces it, though they may still reject the replacement.
 */
export function openToleranceDecisions(
  tolerance: Tolerance,
  approved: ApprovedTolerances,
  callerId: string,
  holder: PermissionHolder,
): OpenDecisions<ToleranceDecision> {
  const decidedByCaller = (row: Tolerance | null | undefined) =>
    typeof row?.decidedBy === 'string' && isSameUser(row.decidedBy, callerId);
  const mayApprove = canApproveTolerances(holder);
  if (tolerance.status === 'APPROVED') {
    if (!mayApprove) return { open: [] };
    return decidedByCaller(tolerance)
      ? { open: [], note: 'You approved this tolerance, so someone else must retire it.' }
      : { open: ['retire'] };
  }
  if (tolerance.status !== 'PENDING') return { open: [] };
  const isProposer = isSameUser(tolerance.proposedBy, callerId);
  if (!isProposer && mayApprove && decidedByCaller(toleranceInForce(approved, tolerance))) {
    return {
      open: ['reject'],
      note: 'You approved the tolerance this one replaces, so someone else must approve it.',
    };
  }
  return pendingDecisions({
    isProposer,
    mayApprove,
    mayPropose: canProposeTolerances(holder),
    note: 'You proposed this tolerance, so someone else must approve or reject it.',
  });
}

/** What approving does: what it replaces, and whether it switches the check on. */
export function approveToleranceDescription(
  tolerance: Tolerance,
  approved: ApprovedTolerances,
): string {
  const inForce = toleranceInForce(approved, tolerance);
  const replaces =
    inForce === undefined
      ? 'It replaces the one in force, if there is one.'
      : inForce === null
        ? null
        : `It replaces the one in force, ${bandText(inForce)}, which is then retired.`;
  const isDefault = tolerance.currencyCode === null;
  const effect =
    isDefault && inForce === null
      ? 'This switches the check on: journals in a foreign currency are refused when their rate is too far from the approved one, or when there is no approved rate recent enough.'
      : !isDefault && toleranceInForce(approved, { currencyCode: null }) === null
        ? 'It does nothing until a default tolerance is approved.'
        : null;
  const scope = tolerance.currencyCode ?? 'default';
  return [`The ${scope} tolerance becomes ${termsText(tolerance)}.`, replaces, effect]
    .filter((part) => part !== null)
    .join(' ');
}

/** What retiring does. */
export function retireToleranceDescription({ currencyCode }: Scope): string {
  return currencyCode === null
    ? 'This switches the check off for every currency, including those with their own tolerance, until another default is approved.'
    : `${currencyCode} then follows the default tolerance, if there is one.`;
}

/** Whether journals are checked at the moment, which only an approved default decides. */
export function checkStateText(approved: ApprovedTolerances): string {
  const inForce = toleranceInForce(approved, { currencyCode: null });
  if (inForce === undefined) return "We couldn't read whether journals are being checked.";
  return inForce === null
    ? "Journals aren't being checked. The check starts when a default tolerance is approved."
    : `Journals are being checked. The default tolerance is ${termsText(inForce)}.`;
}
