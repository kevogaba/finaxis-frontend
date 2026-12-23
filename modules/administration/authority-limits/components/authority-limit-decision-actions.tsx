'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import {
  approveAuthorityLimit,
  rejectAuthorityLimit,
  withdrawAuthorityLimit,
} from '../authority-limit-actions';
import type { DecisionKind } from '../authority-limit-decision-rules';

interface CopyFor {
  label: string;
  title: string;
  description: string;
  success: string;
}

const COPY: Record<DecisionKind, CopyFor> = {
  approve: {
    label: 'Approve',
    title: 'Approve this limit?',
    description:
      'It takes effect from its start date. It replaces the approved limit it follows, which ends the day before.',
    success: 'Limit approved',
  },
  reject: {
    label: 'Reject',
    title: 'Reject this limit?',
    description: 'It is closed without taking effect. The reason is kept on the record.',
    success: 'Limit rejected',
  },
  withdraw: {
    label: 'Withdraw',
    title: 'Withdraw this proposal?',
    description: 'It is closed without taking effect. The proposer can propose it again.',
    success: 'Proposal withdrawn',
  },
};

/** Approve and withdraw confirm; reject asks for its reason (ReasonDialog, AGENTS.md). */
const CONFIRMED: readonly DecisionKind[] = ['approve', 'withdraw'];
const ACTIONS = {
  approve: approveAuthorityLimit,
  reject: rejectAuthorityLimit,
  withdraw: withdrawAuthorityLimit,
} as const;

interface AuthorityLimitDecisionActionsProps {
  limitId: string;
  /** Whose limit it is. */
  subject: string;
  /** What is open to the caller now (`openLimitDecisions`). */
  decisions: readonly DecisionKind[];
  /** The organisation the record rendered for (I2): sent so a stale submit is refused. */
  contextOrganisationId?: string;
}

/** The limit record's header actions (docs/ui-patterns.md): the decisions on a PENDING limit. */
export function AuthorityLimitDecisionActions({
  limitId,
  subject,
  decisions,
  contextOrganisationId,
}: AuthorityLimitDecisionActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<DecisionKind | null>(null);
  const items = decisions.map((id) => ({
    id,
    label: COPY[id].label,
    onSelect: () => {
      setOpen(id);
    },
  }));
  const approve = items.find((item) => item.id === 'approve');

  return (
    <>
      <HeaderActions
        subject={subject}
        primary={approve}
        secondary={items.find((item) => item !== approve)}
      />
      {CONFIRMED.map((kind) => (
        <ConfirmDialog
          key={kind}
          open={open === kind}
          title={COPY[kind].title}
          description={COPY[kind].description}
          confirmLabel={COPY[kind].label}
          tone={kind === 'approve' ? 'primary' : 'error'}
          action={ACTIONS[kind]}
          contextOrganisationId={contextOrganisationId}
          onClose={() => {
            setOpen(null);
          }}
          onSuccess={() => {
            setOpen(null);
            notify(COPY[kind].success);
          }}
        >
          <input type="hidden" name="limitId" value={limitId} />
        </ConfirmDialog>
      ))}
      <ReasonDialog
        open={open === 'reject'}
        title={COPY.reject.title}
        description={COPY.reject.description}
        confirmLabel={COPY.reject.label}
        reason="required"
        reasonLabel="Reason for rejecting"
        tone="error"
        action={ACTIONS.reject}
        contextOrganisationId={contextOrganisationId}
        onClose={() => {
          setOpen(null);
        }}
        onSuccess={() => {
          setOpen(null);
          notify(COPY.reject.success);
        }}
        fields={() => <input type="hidden" name="limitId" value={limitId} />}
      />
    </>
  );
}
