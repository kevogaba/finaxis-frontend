'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { approveLoanRules, rejectLoanRules, withdrawLoanRules } from '../loan-product-actions';
import { RUNNING_KEEP } from '../loan-product-rules';
import type { ProposalAct } from '@/modules/payments/proposal-acts';

const LABELS: Record<ProposalAct, string> = {
  approve: 'Approve',
  reject: 'Reject',
  withdraw: 'Withdraw',
};

/** Approve and withdraw are confirmed; reject asks for its reason instead. */
const CONFIRMED = [
  {
    kind: 'approve',
    title: 'Approve these rules?',
    description: `They take effect from their start date. ${RUNNING_KEEP}`,
    success: 'Rules approved',
    tone: 'primary',
    action: approveLoanRules,
  },
  {
    kind: 'withdraw',
    title: 'Withdraw this proposal?',
    description: 'It is closed without taking effect. You can propose rules again.',
    success: 'Proposal withdrawn',
    tone: 'error',
    action: withdrawLoanRules,
  },
] as const;

interface LoanRulesActionsProps {
  versionId: string;
  subject: string;
  /** What is open to the caller now (`rulesActs`). */
  acts: readonly ProposalAct[];
  /** The organisation the record rendered for: sent so a stale submit is refused. */
  contextOrganisationId?: string;
}

/** The record's header actions: the decisions on a PENDING version. */
export function LoanRulesActions({
  versionId,
  subject,
  acts,
  contextOrganisationId,
}: LoanRulesActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<ProposalAct | null>(null);
  const close = () => {
    setOpen(null);
  };
  const items = acts.map((id) => ({
    id,
    label: LABELS[id],
    onSelect: () => {
      setOpen(id);
    },
  }));
  const approve = items.find((item) => item.id === 'approve');
  const idField = <input type="hidden" name="versionId" value={versionId} />;

  return (
    <>
      <HeaderActions
        subject={subject}
        primary={approve}
        secondary={items.find((item) => item !== approve)}
      />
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
        title="Reject these rules?"
        description="They are closed without taking effect. The reason is kept on the record."
        confirmLabel={LABELS.reject}
        reason="required"
        reasonLabel="Reason for rejecting"
        tone="error"
        action={rejectLoanRules}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={() => {
          close();
          notify('Rules rejected');
        }}
        fields={() => idField}
      />
    </>
  );
}
