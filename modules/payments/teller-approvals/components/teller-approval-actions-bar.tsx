'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import {
  approveTellerRequest,
  rejectTellerRequest,
  withdrawTellerRequest,
} from '../teller-approval-actions';
import type { TellerApprovalAct } from '../teller-approval-rules';

const LABELS: Record<TellerApprovalAct, string> = {
  approve: 'Approve',
  reject: 'Reject',
  withdraw: 'Withdraw',
};

/** The request's header actions: the decision, or using what was approved. */
export function TellerApprovalActionsBar({
  approvalId,
  subject,
  acts,
  useHref,
  contextOrganisationId,
}: {
  approvalId: string;
  /** Such as "KES 600,000.00 from Amina Yusuf". */
  subject: string;
  acts: readonly TellerApprovalAct[];
  /** Where the teller uses the approval, once they can. */
  useHref?: string;
  contextOrganisationId: string;
}) {
  const notify = useToast();
  const [open, setOpen] = useState<TellerApprovalAct | null>(null);
  const close = () => {
    setOpen(null);
  };
  const succeed = (message: string) => () => {
    close();
    notify(message);
  };
  const items = acts.map((id): HeaderAction => ({
    id,
    label: LABELS[id],
    danger: id !== 'approve',
    onSelect: () => {
      setOpen(id);
    },
  }));
  const primary: HeaderAction | undefined = useHref
    ? { id: 'use', label: 'Take the cash', href: useHref }
    : items.find(({ id }) => id === 'approve');
  const [secondary, ...more] = items.filter((item) => item !== primary);
  const idField = <input type="hidden" name="approvalId" value={approvalId} />;
  const dialog = { contextOrganisationId, onClose: close };
  return (
    <>
      <HeaderActions subject={subject} primary={primary} secondary={secondary} more={more} />
      <ConfirmDialog
        {...dialog}
        open={open === 'approve'}
        title="Approve this?"
        description={`${subject}. The teller can do it once, until their till closes, for exactly this member and amount.`}
        confirmLabel={LABELS.approve}
        action={approveTellerRequest}
        onSuccess={succeed('Request approved')}
      >
        {idField}
      </ConfirmDialog>
      <ConfirmDialog
        {...dialog}
        open={open === 'withdraw'}
        title="Withdraw this request?"
        description="No cash was taken. You can ask again."
        confirmLabel={LABELS.withdraw}
        tone="error"
        action={withdrawTellerRequest}
        onSuccess={succeed('Request withdrawn')}
      >
        {idField}
      </ConfirmDialog>
      <ReasonDialog
        {...dialog}
        open={open === 'reject'}
        title="Reject this request?"
        description="The teller can't go on with it. They see your reason."
        confirmLabel={LABELS.reject}
        reason="required"
        tone="error"
        action={rejectTellerRequest}
        onSuccess={succeed('Request rejected')}
        fields={() => idField}
      />
    </>
  );
}
