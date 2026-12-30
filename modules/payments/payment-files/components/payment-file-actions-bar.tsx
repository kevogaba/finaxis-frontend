'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import {
  approvePaymentFile,
  makePaymentFile,
  rejectPaymentFile,
  settlePaymentFile,
  withdrawPaymentFile,
} from '../payment-file-actions';
import type { PaymentFileAct } from '../payment-file-rules';

const LABELS: Record<PaymentFileAct, string> = {
  approve: 'Approve',
  reject: 'Reject',
  withdraw: 'Withdraw',
  make: 'Make the file',
  settle: 'All the rest were paid',
};
const PRIMARY: readonly PaymentFileAct[] = ['approve', 'make', 'settle'];

/** Reject asks for its reason instead. */
const CONFIRMED = [
  {
    kind: 'approve',
    title: 'Approve this payment file?',
    description:
      'Where each member is paid is fixed now, and the payouts are booked in the accounts. After that a payout can only be marked as failed.',
    success: 'Payment file approved',
    tone: 'primary',
    action: approvePaymentFile,
  },
  {
    kind: 'withdraw',
    title: 'Withdraw this payment file?',
    description: 'Nobody is paid, and its payouts wait again.',
    success: 'Payment file withdrawn',
    tone: 'error',
    action: withdrawPaymentFile,
  },
  {
    kind: 'make',
    title: 'Make the file now?',
    description:
      'It is made once and never changes, so nobody can be paid twice. Mark a payout that must not go out as failed first.',
    success: 'File made',
    tone: 'primary',
    action: makePaymentFile,
  },
  {
    kind: 'settle',
    title: 'Were all the rest paid?',
    description:
      'Every payout in this file that nobody marked as failed becomes paid. This can’t be taken back here, so mark the ones that failed first.',
    success: 'Payouts marked as paid',
    tone: 'primary',
    action: settlePaymentFile,
  },
] as const;

/** What can be done to a payment file now, in the record's header. */
export function PaymentFileActions({
  fileId,
  subject,
  acts,
  contextOrganisationId,
}: {
  fileId: string;
  subject: string;
  /** What is open to the caller now (`paymentFileActs`). */
  acts: readonly PaymentFileAct[];
  contextOrganisationId: string;
}) {
  const notify = useToast();
  const [open, setOpen] = useState<PaymentFileAct | null>(null);
  const close = () => {
    setOpen(null);
  };
  const succeed = (message: string) => () => {
    close();
    notify(message);
  };
  const items = acts.map((id): HeaderAction & { id: PaymentFileAct } => ({
    id,
    label: LABELS[id],
    onSelect: () => {
      setOpen(id);
    },
  }));
  const primary = items.find(({ id }) => PRIMARY.includes(id));
  const secondary = items.find((item) => item !== primary);
  const idField = <input type="hidden" name="fileId" value={fileId} />;
  return (
    <>
      <HeaderActions subject={subject} primary={primary} secondary={secondary} />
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
          onSuccess={succeed(success)}
        >
          {idField}
        </ConfirmDialog>
      ))}
      <ReasonDialog
        open={open === 'reject'}
        title="Reject this payment file?"
        description="Nobody is paid, and its payouts wait again. The reason is kept on the record."
        confirmLabel={LABELS.reject}
        reason="required"
        reasonLabel="Reason for rejecting"
        tone="error"
        action={rejectPaymentFile}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={succeed('Payment file rejected')}
        fields={() => idField}
      />
    </>
  );
}
