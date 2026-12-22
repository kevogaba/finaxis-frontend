import { canTenantWide, ownAccessBlocked, type PermissionHolder } from '@/auth/permissions';
import type { AuthorityLimitStatus } from './authority-limit-contract';

/**
 * Which decisions a limit's record offers the caller (ADR 0060 K and L; `docs/api/foundation-api.md`,
 * "Authority Limits (#508)"). Client-safe. A decision the caller may not take is left out; one the
 * caller may take but is blocked from (the proposer's own limit, or the self rule) is shown
 * disabled with its reason, as the branch and tenant records do.
 */

export type DecisionKind = 'approve' | 'reject' | 'withdraw';

export interface DecisionOffer {
  kind: DecisionKind;
  enabled: boolean;
  /** Said under the disabled action; null when it is enabled. */
  reason: string | null;
}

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
 * The decisions on offer, in the order the record shows them. Only a PENDING limit has any. The
 * proposer may not approve or reject it, and withdraw is theirs alone; the self rule (`user.assign_self`)
 * gates an approval of a subject the caller holds, and takes no part in a rejection or a withdrawal.
 */
export function decisionOffers(input: DecisionInput): DecisionOffer[] {
  if (input.status !== 'PENDING') return [];
  const offers: DecisionOffer[] = [];
  const isProposer = input.proposedBy === input.callerId;
  if (canTenantWide(input.holder, 'authority_limit.approve')) {
    const blocked = decideBlock(input, isProposer);
    offers.push({ kind: 'approve', enabled: blocked === null, reason: blocked });
    offers.push({
      kind: 'reject',
      enabled: !isProposer,
      reason: isProposer ? PROPOSER_BLOCK : null,
    });
  }
  if (isProposer && canTenantWide(input.holder, 'authority_limit.propose')) {
    offers.push({ kind: 'withdraw', enabled: true, reason: null });
  }
  return offers;
}

/** Why the caller may not approve: the proposer first, then the self rule; null when neither. */
function decideBlock(input: DecisionInput, isProposer: boolean): string | null {
  if (isProposer) return PROPOSER_BLOCK;
  return ownAccessBlocked(input.subjectIsCaller, input.holder) ? SELF_BLOCK : null;
}
