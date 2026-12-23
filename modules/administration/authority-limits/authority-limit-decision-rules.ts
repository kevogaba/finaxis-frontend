import { canTenantWide, ownAccessBlocked, type PermissionHolder } from '@/auth/permissions';
import type { AuthorityLimitStatus } from './authority-limit-contract';

/**
 * Which decisions a limit's record offers the caller (ADR 0060 K and L; `docs/api/foundation-api.md`,
 * "Authority Limits (#508)"). Client-safe. A decision the caller may not take is left out;
 * where the caller is what stands in the way (the proposer's own limit, or the self rule) the note
 * says so.
 */

export type DecisionKind = 'approve' | 'reject' | 'withdraw';

export interface DecisionInput {
  status: AuthorityLimitStatus;
  proposedBy: string;
  callerId: string;
  /** The subject is the caller, or a role the caller holds (ACTIVE at any scope). */
  subjectIsCaller: boolean;
  holder: PermissionHolder;
}

const PROPOSER_BLOCK = 'You proposed this limit, so someone else must decide it.';
const SELF_BLOCK =
  'This limit is on you or a role you hold, so approving it needs the permission to assign access to yourself.';

/**
 * The decisions open to the caller, and the note for the one the caller holds up. Only a PENDING
 * limit has any. The proposer may not approve or reject it, and withdraw is theirs alone; the self
 * rule (`user.assign_self`) gates an approval of a subject the caller holds, and takes no part in a
 * rejection or a withdrawal.
 */
export function openLimitDecisions(input: DecisionInput): {
  decisions: DecisionKind[];
  note: string | null;
} {
  const { holder } = input;
  if (input.status !== 'PENDING') return { decisions: [], note: null };
  const decides = canTenantWide(holder, 'authority_limit.approve');
  if (input.proposedBy === input.callerId) {
    const withdraws = canTenantWide(holder, 'authority_limit.propose');
    return {
      decisions: withdraws ? ['withdraw'] : [],
      note: withdraws || decides ? PROPOSER_BLOCK : null,
    };
  }
  if (!decides) return { decisions: [], note: null };
  return ownAccessBlocked(input.subjectIsCaller, holder)
    ? { decisions: ['reject'], note: SELF_BLOCK }
    : { decisions: ['approve', 'reject'], note: null };
}
