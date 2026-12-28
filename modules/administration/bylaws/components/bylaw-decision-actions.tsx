'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { approveBylaws, rejectBylaws, withdrawBylaws } from '../bylaw-actions';
import type { BylawDecision } from '../bylaw-rules';

const LABELS: Record<BylawDecision, string> = {
  approve: 'Approve',
  reject: 'Reject',
  withdraw: 'Withdraw',
};

/** Approve and withdraw are confirmed; reject asks for its reason instead. */
const CONFIRMED = [
  {
    kind: 'approve',
    title: 'Approve these by-laws?',
    description:
      'They take effect from their start date. The approved version before them ends the day before.',
    success: 'By-laws approved',
    tone: 'primary',
    action: approveBylaws,
  },
  {
    kind: 'withdraw',
    title: 'Withdraw this proposal?',
    description: 'It is closed without taking effect. You can propose the by-laws again.',
    success: 'Proposal withdrawn',
    tone: 'error',
    action: withdrawBylaws,
  },
] as const;

interface BylawDecisionActionsProps {
  versionId: string;
  subject: string;
  /** What is open to the caller now (`openBylawDecisions`). */
  decisions: readonly BylawDecision[];
  /** The organisation the record rendered for: sent so a stale submit is refused. */
  contextOrganisationId?: string;
}

/** The record's header actions: the decisions on a PENDING version. */
export function BylawDecisionActions({
  versionId,
  subject,
  decisions,
  contextOrganisationId,
}: BylawDecisionActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<BylawDecision | null>(null);
  const close = () => {
    setOpen(null);
  };
  const items = decisions.map((id) => ({
    id,
    label: LABELS[id],
    onSelect: () => {
      setOpen(id);
    },
  }));
  const approve = items.find((item) => item.id === 'approve');
  const [counterpart, ...rest] = items.filter((item) => item !== approve);
  const idField = <input type="hidden" name="versionId" value={versionId} />;

  return (
    <>
      <HeaderActions subject={subject} primary={approve} secondary={counterpart} more={rest} />
      {CONFIRMED.map(({ kind, title, description, success, tone, action }) => (
        <ConfirmDialog
          key={kind}
          open={open === kind}
          title={title}
          description={description}
          confirmLabel={LABELS[kind]}
          tone={tone}
          action={action}
          contextOrganisationId={contextOrganisationId}
          onClose={close}
          onSuccess={() => {
            close();
            notify(success);
          }}
        >
          {idField}
        </ConfirmDialog>
      ))}
      <ReasonDialog
        open={open === 'reject'}
        title="Reject these by-laws?"
        description="They are closed without taking effect. The reason is kept on the record."
        confirmLabel={LABELS.reject}
        reason="required"
        reasonLabel="Reason for rejecting"
        tone="error"
        action={rejectBylaws}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={() => {
          close();
          notify('By-laws rejected');
        }}
        fields={() => idField}
      />
    </>
  );
}
