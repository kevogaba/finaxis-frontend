'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { FormAction } from '@/lib/api/action-result';
import type { ProposalAct } from '@/modules/payments/proposal-acts';

const LABELS: Record<ProposalAct, string> = {
  approve: 'Approve',
  reject: 'Reject',
  withdraw: 'Withdraw',
};

interface Words {
  title: string;
  description: string;
  /** Said once it is done. */
  success: string;
}

interface ProposalDecisionProps {
  id: string;
  subject: string;
  /** What is open to the caller now (`proposalActs`). */
  acts: readonly ProposalAct[];
  words: Record<ProposalAct, Words>;
  /** The Server Action of each act. */
  actions: Record<ProposalAct, FormAction>;
  /** Where a holder goes to propose another, beside or instead of the acts. */
  propose?: { label: string; href: string };
  /** The organisation the record rendered for: sent so a stale submit is refused. */
  contextOrganisationId?: string;
}

/** A record's header actions while it waits: approve and withdraw are confirmed, and reject asks for
 * its reason. */
export function ProposalDecision({
  id,
  subject,
  acts,
  words,
  actions,
  propose,
  contextOrganisationId,
}: ProposalDecisionProps) {
  const notify = useToast();
  const [open, setOpen] = useState<ProposalAct | null>(null);
  const close = () => {
    setOpen(null);
  };
  const items = acts.map((act) => ({
    id: act,
    label: LABELS[act],
    onSelect: () => {
      setOpen(act);
    },
  }));
  const main =
    items.find((item) => item.id === 'approve') ?? (propose && { id: 'propose', ...propose });
  const idField = <input type="hidden" name="id" value={id} />;
  const dialog = (act: ProposalAct) => ({
    open: open === act,
    title: words[act].title,
    description: words[act].description,
    confirmLabel: LABELS[act],
    action: actions[act],
    contextOrganisationId,
    onClose: close,
    onSuccess: () => {
      close();
      notify(words[act].success);
    },
  });
  return (
    <>
      <HeaderActions
        subject={subject}
        primary={main}
        secondary={items.find((item) => item !== main)}
      />
      <ConfirmDialog {...dialog('approve')} tone="primary">
        {idField}
      </ConfirmDialog>
      <ConfirmDialog {...dialog('withdraw')} tone="error">
        {idField}
      </ConfirmDialog>
      <ReasonDialog
        {...dialog('reject')}
        reason="required"
        reasonLabel="Reason for rejecting"
        tone="error"
        fields={() => idField}
      />
    </>
  );
}
