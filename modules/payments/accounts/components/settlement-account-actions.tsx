'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import {
  approveAccount,
  closeAccount,
  rejectAccount,
  withdrawAccount,
} from '../settlement-account-actions';
import { accountPath, type AccountAct } from '../settlement-account-rules';

const LABELS: Record<AccountAct, string> = {
  approve: 'Approve',
  reject: 'Reject',
  withdraw: 'Withdraw',
  edit: 'Edit settings',
  close: 'Close account',
};

/** Reject asks for its reason instead, and Edit is a page. */
const CONFIRMED = [
  {
    kind: 'approve',
    title: 'Approve this account?',
    description:
      'Money can then be recorded on it. Its kind, branch, number and mapping set can never be changed, so check them first.',
    success: 'Account approved',
    tone: 'primary',
    action: approveAccount,
  },
  {
    kind: 'withdraw',
    title: 'Withdraw this proposal?',
    description: 'It is closed without being used. You can propose the account again.',
    success: 'Proposal withdrawn',
    tone: 'error',
    action: withdrawAccount,
  },
  {
    kind: 'close',
    title: 'Close this account?',
    description:
      "No more money can be recorded on it, and it can't be opened again. Its code can't be used for another account.",
    success: 'Account closed',
    tone: 'error',
    action: closeAccount,
  },
] as const;

interface SettlementAccountActionsProps {
  accountId: string;
  subject: string;
  /** What is open to the caller now (`accountActs`). */
  acts: readonly AccountAct[];
  /** The organisation the record rendered for: sent so a stale submit is refused. */
  contextOrganisationId: string;
}

/** The record's header actions: the decisions on a proposal, or the changes to an account in use. */
export function SettlementAccountActions({
  accountId,
  subject,
  acts,
  contextOrganisationId,
}: SettlementAccountActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<AccountAct | null>(null);
  const close = () => {
    setOpen(null);
  };
  const items = acts.map((id): HeaderAction =>
    id === 'edit'
      ? { id, label: LABELS[id], href: `${accountPath(accountId)}/edit` }
      : {
          id,
          label: LABELS[id],
          danger: id === 'close',
          onSelect: () => {
            setOpen(id);
          },
        },
  );
  const primary = items.find(({ id }) => id === 'approve');
  const [secondary, ...more] = items.filter((item) => item !== primary);
  const idField = <input type="hidden" name="accountId" value={accountId} />;

  return (
    <>
      <HeaderActions subject={subject} primary={primary} secondary={secondary} more={more} />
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
        title="Reject this account?"
        description="It is closed without being used. The reason is kept on the record."
        confirmLabel={LABELS.reject}
        reason="required"
        reasonLabel="Reason for rejecting"
        tone="error"
        action={rejectAccount}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={() => {
          close();
          notify('Account rejected');
        }}
        fields={() => idField}
      />
    </>
  );
}
