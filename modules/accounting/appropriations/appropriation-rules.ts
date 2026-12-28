import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { compareAmounts, formatAmount, sumAmounts } from '@/lib/accounting/money';
import type { Appropriation, AppropriationLine } from './appropriation-contract';

export type AppropriationTransition =
  'submit' | 'cancel' | 'cancelStranded' | 'approve' | 'reject' | 'reverse';
/** What the record offers: its transitions, and the form that changes a draft. */
export type AppropriationAction = AppropriationTransition | 'edit';

/** Reading appropriations needs `appropriation.view` tenant-wide. */
export function canReadAppropriations(holder: PermissionHolder): boolean {
  return canTenantWide(holder, 'appropriation.view');
}

/** Preparing one, and submitting or cancelling a draft, needs the prepare code with its views. */
export function canPrepareAppropriations(holder: PermissionHolder): boolean {
  return canAllTenantWide(holder, withViews(['appropriation.prepare']));
}

export function canApproveAppropriations(holder: PermissionHolder): boolean {
  return canAllTenantWide(holder, withViews(['appropriation.approve']));
}

/** The platform reverses under the journals' own code, and answers with the appropriation. */
function canReverseAppropriations(holder: PermissionHolder): boolean {
  return canReadAppropriations(holder) && canAllTenantWide(holder, withViews(['journal.reverse']));
}

/** An administrator's way out of a draft whose maker has left. */
function canCancelStranded(holder: PermissionHolder): boolean {
  return (
    canReadAppropriations(holder) &&
    canAllTenantWide(holder, withViews(['accounting_draft.cancel']))
  );
}

/** What the platform would refuse about the lines as things stand, before anyone submits them. */
export function limitWarnings({
  lines,
  limits,
  functionalCurrencyCode: currency,
}: Pick<Appropriation, 'lines' | 'limits' | 'functionalCurrencyCode'>): string[] {
  if (limits === null) return [];
  const own = lines ?? [];
  const reserve = sumAmounts(
    own.filter((line) => line.kind === 'STATUTORY_RESERVE').map((line) => line.amount),
  );
  const { minimumReserve, retainedEarnings } = limits;
  return [
    ...(minimumReserve !== null && compareAmounts(reserve, minimumReserve) < 0
      ? [
          `The statutory reserve gets ${formatAmount(reserve, currency)}, below the minimum of ${formatAmount(minimumReserve, currency)}.`,
        ]
      : []),
    ...(retainedEarnings !== null && compareAmounts(linesTotal(own), retainedEarnings) > 0
      ? [
          `The transfers take ${formatAmount(linesTotal(own), currency)}, more than the ${formatAmount(retainedEarnings, currency)} retained earnings holds.`,
        ]
      : []),
  ];
}

/** A rejected one is a draft again: the platform keeps who rejected it and why. */
export function isRejectedDraft(appropriation: Pick<Appropriation, 'status' | 'decidedBy'>) {
  return appropriation.status === 'DRAFT' && appropriation.decidedBy !== null;
}

/** What the lines take out of retained earnings. */
export function linesTotal(lines: readonly AppropriationLine[]): string {
  return sumAmounts(lines.map((line) => line.amount));
}

/**
 * What the reader may do now, and the note when the next step waits on someone else. A draft is its
 * maker's alone, the maker and the submitter never decide, and none of the three people who made,
 * submitted or approved it reverses it. An administrator may cancel a draft that isn't theirs.
 */
export function appropriationNextSteps(
  holder: PermissionHolder,
  appropriation: Pick<Appropriation, 'status' | 'createdBy' | 'submittedBy' | 'decidedBy'>,
  userId: string,
): { actions: AppropriationAction[]; note?: string } {
  const isMaker = appropriation.createdBy === userId || appropriation.submittedBy === userId;
  switch (appropriation.status) {
    case 'DRAFT': {
      const stranded: AppropriationAction[] = canCancelStranded(holder) ? ['cancelStranded'] : [];
      if (!canPrepareAppropriations(holder)) return { actions: stranded };
      return appropriation.createdBy === userId
        ? { actions: ['submit', 'edit', 'cancel'] }
        : {
            actions: stranded,
            note: 'Only the person who created this draft can change or submit it; if they no longer can, an administrator can cancel it.',
          };
    }
    case 'PENDING_APPROVAL':
      if (isMaker) {
        return {
          actions: [],
          note: 'You prepared this appropriation, so someone else must approve it. If something is wrong, ask an approver to reject it.',
        };
      }
      return { actions: canApproveAppropriations(holder) ? ['approve', 'reject'] : [] };
    case 'POSTED':
      if (!canReverseAppropriations(holder)) return { actions: [] };
      return isMaker || appropriation.decidedBy === userId
        ? {
            actions: [],
            note: 'You prepared or approved this appropriation, so someone else must reverse it.',
          }
        : { actions: ['reverse'] };
    default:
      return { actions: [] };
  }
}
