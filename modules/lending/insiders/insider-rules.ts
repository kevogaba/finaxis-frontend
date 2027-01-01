import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { formatBusinessDate } from '@/lib/format';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { proposalActs, type ProposalActs } from '@/modules/payments/proposal-acts';
import type { Capacity, Insider, Relationship } from './insider-contract';

export const INSIDERS_PATH = '/loans/insiders';
export const NEW_INSIDER_PATH = `${INSIDERS_PATH}/new`;
export const insiderPath = (insiderId: string) => `${INSIDERS_PATH}/${insiderId}`;

export const CAPACITY_LABELS: Record<Capacity, string> = {
  BOARD: 'Board member',
  COMMITTEE: 'Committee member',
  MANAGER: 'Manager',
  EMPLOYEE: 'Employee',
  RELATED: 'Relative or business of an insider',
};
export const RELATIONSHIP_LABELS: Record<Relationship, string> = {
  SPOUSE: 'Husband or wife',
  CHILD: 'Child',
  PARENT: 'Parent',
  SIBLING: 'Brother or sister',
  BUSINESS: 'Business they own or run',
  OTHER: 'Other',
};

/** Why the person is an insider. `related` names the insider a relative belongs to. */
export const reasonLabel = (
  { capacity, relationship }: Pick<Insider, 'capacity' | 'relationship'>,
  related: string | null,
): string =>
  relationship === null || related === null
    ? CAPACITY_LABELS[capacity]
    : `${RELATIONSHIP_LABELS[relationship]} of ${related}`;

/** What is known of an entry's end, for its row and its record. */
export function endLabel(end: Insider['end']): string | null {
  if (end === null) return null;
  const on = formatBusinessDate(end.endsOn, 'short');
  return end.agreedBy === null ? `End on ${on} waits for approval` : `Until ${on}`;
}

export const viewsInsiders = (holder: PermissionHolder): boolean =>
  canTenantWide(holder, 'loan_insider.view');
export const proposesInsiders = (holder: PermissionHolder): boolean =>
  canAllTenantWide(holder, withViews(['loan_insider.propose']));
const decidesInsiders = (holder: PermissionHolder): boolean =>
  canAllTenantWide(holder, withViews(['loan_insider.approve']));
/** The staff login is found among the institution's users. */
export const findsStaff = (holder: PermissionHolder): boolean => canTenantWide(holder, 'user.view');

/** Whoever asked for what waits on this entry: the entry itself, or its end. */
export const askedBy = ({ status, proposedBy, end }: Insider): string | null => {
  if (status === 'PENDING') return proposedBy;
  return end?.agreedBy === null ? end.proposedBy : null;
};

/** What this person can do to an entry that waits for a second person. */
export const insiderActs = (
  insider: Pick<Insider, 'status' | 'proposedBy'>,
  callerId: string,
  holder: PermissionHolder,
  secondPerson: SwitchState,
): ProposalActs =>
  insider.status === 'PENDING'
    ? proposalActs({
        proposedBy: insider.proposedBy,
        callerId,
        decides: decidesInsiders(holder),
        proposes: proposesInsiders(holder),
        secondPerson,
        subject: 'this entry',
      })
    : { acts: [] };

export type EndAct = 'set' | 'approve' | 'cancel';

/** What this person can do about the end of an approved entry: set one, agree to it, or drop it. */
export function endActs(
  { status, end }: Pick<Insider, 'status' | 'end'>,
  callerId: string,
  holder: PermissionHolder,
  secondPerson: SwitchState,
): { acts: EndAct[]; note?: string } {
  if (status !== 'APPROVED') return { acts: [] };
  const proposes = proposesInsiders(holder);
  if (end === null) return { acts: proposes ? ['set'] : [] };
  if (end.agreedBy !== null) return { acts: [] };
  const decision = proposalActs({
    proposedBy: end.proposedBy,
    callerId,
    decides: decidesInsiders(holder),
    proposes,
    secondPerson,
    subject: 'this end date',
  });
  return {
    acts: [
      ...(decision.acts.includes('approve') ? (['approve'] as const) : []),
      // Anybody who keeps the register may drop an end that nobody agreed to yet.
      ...(proposes ? (['cancel'] as const) : []),
    ],
    note: decision.note,
  };
}
