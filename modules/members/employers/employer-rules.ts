import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import type { Employer } from './employer-contract';

export const EMPLOYERS_PATH = '/members/employers';

export type EmployerProposal = 'REGISTRATION' | 'CHANGE' | 'DEACTIVATION' | 'REACTIVATION';

/** What a waiting proposal is, as the list and the record name it. */
export const PROPOSAL_LABELS: Record<EmployerProposal, string> = {
  REGISTRATION: 'Registration',
  CHANGE: 'Change',
  DEACTIVATION: 'Deactivation',
  REACTIVATION: 'Reactivation',
};

/** What waits for a second person. The platform doesn't name it: the fields it is kept in do. */
export function waitingProposal(employer: Employer): EmployerProposal | null {
  if (employer.status === 'PENDING_APPROVAL') return 'REGISTRATION';
  if (employer.proposedName !== null) return 'CHANGE';
  if (employer.proposedStatus === null) return null;
  return employer.proposedStatus === 'INACTIVE' ? 'DEACTIVATION' : 'REACTIVATION';
}

/** How the latest proposal ended, or null while it waits. */
export function lastOutcome(employer: Employer): 'Approved' | 'Rejected' | 'Withdrawn' | null {
  if (employer.decidedBy === null) return null;
  if (employer.proposalWithdrawn) return 'Withdrawn';
  return employer.decisionReason === null ? 'Approved' : 'Rejected';
}

const NO_CHANGE = 'No change';

/** What a waiting change does to each value. */
export function proposedChanges(employer: Employer): { name: string; checkOffCode: string } {
  const { name, checkOffCode, proposedName, proposedCheckOffCode } = employer;
  return {
    name: proposedName === null || proposedName === name ? NO_CHANGE : proposedName,
    checkOffCode:
      proposedCheckOffCode === checkOffCode ? NO_CHANGE : (proposedCheckOffCode ?? 'Removed'),
  };
}

export type EmployerAction =
  'edit' | 'deactivate' | 'reactivate' | 'approve' | 'reject' | 'withdraw';

/** Both codes count tenant-wide only, each with the view: an employer has no branch. */
export const managesEmployers = (holder: PermissionHolder): boolean =>
  canAllTenantWide(holder, withViews(['employer.manage']));
const decidesEmployers = (holder: PermissionHolder): boolean =>
  canAllTenantWide(holder, withViews(['employer.approve']));

/** What this person can do to the employer now. Only the proposer withdraws, and they decide only
 * where the society turned the second person off: `secondPerson` is that switch, and where it can't
 * be read the platform's refusal explains. While something waits nothing else can be proposed. */
export function employerActions(
  employer: Employer,
  callerId: string,
  holder: PermissionHolder,
  secondPerson: SwitchState = 'on',
): EmployerAction[] {
  const manages = managesEmployers(holder);
  if (waitingProposal(employer) !== null) {
    const own = employer.proposedBy === callerId;
    const decides = (!own || secondPerson !== 'on') && decidesEmployers(holder);
    return [
      ...(decides ? (['approve', 'reject'] as const) : []),
      ...(own && manages ? (['withdraw'] as const) : []),
    ];
  }
  if (!manages) return [];
  if (employer.status === 'ACTIVE') return ['edit', 'deactivate'];
  return employer.status === 'INACTIVE' ? ['edit', 'reactivate'] : [];
}
