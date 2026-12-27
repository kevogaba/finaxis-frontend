'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { approveShareTerms, rejectShareTerms, withdrawShareTerms } from '../share-product-actions';
import type { TermsAct } from '../share-product-rules';

const LABELS: Record<TermsAct, string> = {
  approve: 'Approve',
  reject: 'Reject',
  withdraw: 'Withdraw',
};

/** Approve and withdraw are confirmed; reject asks for its reason instead. */
const CONFIRMED = [
  {
    kind: 'approve',
    title: 'Approve these terms?',
    description:
      'They take effect from their start date. The approved version before them ends the day before.',
    success: 'Terms approved',
    tone: 'primary',
    action: approveShareTerms,
  },
  {
    kind: 'withdraw',
    title: 'Withdraw this proposal?',
    description: 'It is closed without taking effect. You can propose terms again.',
    success: 'Proposal withdrawn',
    tone: 'error',
    action: withdrawShareTerms,
  },
] as const;

interface ShareTermsActionsProps {
  versionId: string;
  subject: string;
  /** What is open to the caller now (`termsActs`). */
  acts: readonly TermsAct[];
  /** The organisation the record rendered for: sent so a stale submit is refused. */
  contextOrganisationId?: string;
}

/** The record's header actions: the decisions on a PENDING version. */
export function ShareTermsActions({
  versionId,
  subject,
  acts,
  contextOrganisationId,
}: ShareTermsActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<TermsAct | null>(null);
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
        title="Reject these terms?"
        description="They are closed without taking effect. The reason is kept on the record."
        confirmLabel={LABELS.reject}
        reason="required"
        reasonLabel="Reason for rejecting"
        tone="error"
        action={rejectShareTerms}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={() => {
          close();
          notify('Terms rejected');
        }}
        fields={() => idField}
      />
    </>
  );
}
