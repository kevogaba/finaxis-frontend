import {
  isMaker,
  makerGate,
  type SwitchState,
} from '@/modules/administration/approvals/maker-checker';

export type ProposalAct = 'approve' | 'reject' | 'withdraw';

export interface ProposalActs {
  acts: ProposalAct[];
  /** Why a proposer can't approve, or what happens when they do. */
  note?: string;
}

interface Proposal {
  proposedBy: string;
  callerId: string;
  /** Whether the caller may approve and reject, and whether they may propose and withdraw. */
  decides: boolean;
  proposes: boolean;
  /** The institution's second-person setting for this kind of proposal. */
  secondPerson: SwitchState;
  /** What was proposed, as in "You proposed this account". */
  subject: string;
}

/**
 * What this person can do to a proposal that waits, the same for every kind in Payments (platform
 * ADR 0066). Its proposer withdraws and never rejects; they approve only while the institution has the
 * second person switched off. Where that can't be read, the platform's refusal explains.
 */
export function proposalActs({
  proposedBy,
  callerId,
  decides,
  proposes,
  secondPerson,
  subject,
}: Proposal): ProposalActs {
  if (!isMaker([proposedBy], callerId)) return { acts: decides ? ['approve', 'reject'] : [] };
  const gate = makerGate({ makerIds: [proposedBy], callerId, switchState: secondPerson });
  const approves = decides && gate !== 'blocked';
  const acts: ProposalAct[] = [];
  if (approves) acts.push('approve');
  if (proposes) acts.push('withdraw');
  if (approves && gate === 'allowed-self-approval') {
    return {
      acts,
      note: `You proposed ${subject}. Your institution lets you approve it yourself, and records it as a high-severity event.`,
    };
  }
  if (!approves && acts.length > 0) {
    return { acts, note: `You proposed ${subject}, so someone else must approve it.` };
  }
  return { acts };
}

/** What is left to do while the approved rules can't be read: nobody approves a change they can't
 * see. */
export const withoutComparison = ({ acts, note }: ProposalActs): ProposalActs =>
  acts.includes('approve')
    ? {
        acts: acts.filter((act) => act !== 'approve'),
        note: "We couldn't read the rules approved now, so what changes can't be shown and this can't be approved yet. Reload the page to try again.",
      }
    : { acts, note };
