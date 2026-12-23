import { can, type PermissionHolder } from '@/auth/permissions';
import type { BindingStatus, RegulatoryBinding } from './binding-contract';

/**
 * Labels for a binding's status. `ACTIVE` is "Approved", not "In force": a change may be future-dated,
 * so the row says when it starts and whether it has started only through its period.
 */
export const BINDING_STATUS_LABELS: Record<BindingStatus, string> = {
  PENDING_APPROVAL: 'Awaiting approval',
  ACTIVE: 'Approved',
  ENDED: 'Replaced',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
};

/** The statuses a pack may be requested in (`lockOperating`): an operating institution. */
const OPERATING = ['ACTIVE', 'SUSPENDED'] as const;

export const isOperatingStatus = (status: string): boolean =>
  (OPERATING as readonly string[]).includes(status);

/** The request button and form: the request code and the pack view, on an operating institution. */
export function canRequestBinding(status: string, holder: PermissionHolder): boolean {
  return (
    isOperatingStatus(status) &&
    can(holder, 'regulatory_binding.request') &&
    can(holder, 'regulatory_pack.view')
  );
}

/** Approve and reject: the approve code and the pack view (both mutations require the view). */
export function canDecideBinding(holder: PermissionHolder): boolean {
  return can(holder, 'regulatory_binding.approve') && can(holder, 'regulatory_pack.view');
}

/** The reason said once under a requester's disabled decisions (the platform's 403). */
export const REQUESTER_NOTE = 'You chose this regulatory pack, so someone else must decide.';

/**
 * The reason said once under the decisions of a pending binding whose institution is not operating
 * (a draft or one awaiting its own approval): the platform refuses a decision there
 * (`regulatory.binding_tenant_not_operating`), and the institution's own approval settles it.
 */
export const INSTITUTION_APPROVAL_NOTE = "Decided with the institution's own approval.";

/** Said under the Request button while a request of this institution awaits its decision. */
export const PENDING_REQUEST_NOTE = 'A request is already awaiting approval.';

export interface BindingOffer {
  kind: 'approve' | 'reject';
  enabled: boolean;
  /** Why an offer is disabled, said under the buttons; null when enabled. */
  reason: string | null;
}

/**
 * The decisions a caller may take on a binding: none unless it awaits a decision and the caller
 * may decide. A pending binding of an institution that is not operating is shown with both decisions
 * disabled, never hidden. The requester sees both disabled with the reason too: a second person must
 * decide, which the platform enforces (`regulatory.binding_checker_is_requester`).
 */
export function bindingOffers(
  binding: RegulatoryBinding,
  callerId: string | null,
  holder: PermissionHolder,
  institutionStatus: string,
): BindingOffer[] {
  if (binding.status !== 'PENDING_APPROVAL' || !canDecideBinding(holder)) return [];
  const blocked = !isOperatingStatus(institutionStatus);
  const requester = callerId !== null && binding.requestedBy === callerId;
  const reason = blocked ? INSTITUTION_APPROVAL_NOTE : requester ? REQUESTER_NOTE : null;
  return (['approve', 'reject'] as const).map((kind) => ({
    kind,
    enabled: reason === null,
    reason,
  }));
}

/**
 * The migration sentinels that act on seeded packs and the bootstrap binding (ADR 0060 Q1, V64 and
 * V67): the author and the approver. Neither is a user, so neither is looked up.
 */
export const SEED_AUTHOR_ID = '00000000-0000-0000-0511-000000000001';
export const SEED_APPROVER_ID = '00000000-0000-0000-0511-000000000002';

const SEED_LABELS: ReadonlyMap<string, string> = new Map([
  [SEED_AUTHOR_ID, 'Platform seed (author)'],
  [SEED_APPROVER_ID, 'Platform seed (approver)'],
]);

/** Whether [id] is one of the migration sentinels; a caller filters these out before a user lookup. */
export const isSeedActor = (id: string): boolean => SEED_LABELS.has(id);

/** The label of an actor no name resolved for: a sentence, never a fragment of an id. */
export const UNNAMED_PERSON = 'Unnamed person';

/**
 * A person's label in a history: a migration sentinel by its seed label, "You" for the caller, else
 * their name, else {@link UNNAMED_PERSON}; a dash for no one.
 */
export function personLabel(
  id: string | null,
  callerId: string | null,
  names: ReadonlyMap<string, string>,
): string {
  if (id === null) return '—';
  const seed = SEED_LABELS.get(id);
  if (seed !== undefined) return seed;
  if (id === callerId) return 'You';
  return names.get(id) ?? UNNAMED_PERSON;
}

/**
 * The zone an institution's instants are shown in. A zone the backend accepted but `Intl` refuses
 * (e.g. `UTC+3`) would crash the page, so it falls back to UTC (as `getOrganisationTimeZone` does).
 */
export function institutionZone(timeZone: string): string {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone });
    return timeZone;
  } catch {
    return 'UTC';
  }
}

/** A pack's label with its code (the code alone when the name is not known). */
export function packLabel(code: string, names: ReadonlyMap<string, string>): string {
  const name = names.get(code);
  return name === undefined ? code : `${name} (${code})`;
}
