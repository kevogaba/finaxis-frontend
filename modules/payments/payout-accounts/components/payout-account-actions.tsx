'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import {
  approvePayoutAccount,
  endPayoutAccount,
  rejectPayoutAccount,
  withdrawPayoutAccount,
} from '../payout-account-actions';
import type { PayoutAccountAct } from '../payout-account-rules';

const LABELS: Record<PayoutAccountAct, string> = {
  approve: 'Approve',
  reject: 'Reject',
  withdraw: 'Withdraw',
  end: 'Stop using it',
};

/** The decisions on a proposed payout account, or the end of one in use. */
export function PayoutAccountActions({
  memberId,
  accountId,
  subject,
  acts,
  replaces,
  contextOrganisationId,
}: {
  memberId: string;
  accountId: string;
  subject: string;
  /** What is open to the caller now (`payoutAccountActs`). */
  acts: readonly PayoutAccountAct[];
  /** The account an approval takes the place of, such as "Bank account ending 4567". */
  replaces: string | null;
  contextOrganisationId: string;
}) {
  const notify = useToast();
  const [open, setOpen] = useState<PayoutAccountAct | null>(null);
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
    danger: id === 'end',
    onSelect: () => {
      setOpen(id);
    },
  }));
  const primary = items.find(({ id }) => id === 'approve');
  const [secondary, ...more] = items.filter((item) => item !== primary);
  const dialog = { contextOrganisationId, onClose: close };
  const fields = (
    <>
      <input type="hidden" name="memberId" value={memberId} />
      <input type="hidden" name="accountId" value={accountId} />
    </>
  );
  return (
    <>
      <HeaderActions subject={subject} primary={primary} secondary={secondary} more={more} />
      <ConfirmDialog
        {...dialog}
        open={open === 'approve'}
        title="Pay the member here?"
        description={`Compare the whole account with the member's papers first. The member's money goes there once you approve.${
          replaces ? ` It replaces ${replaces}.` : ''
        }`}
        confirmLabel={LABELS.approve}
        tone="primary"
        action={approvePayoutAccount}
        onSuccess={succeed('Account approved')}
      >
        {fields}
      </ConfirmDialog>
      <ReasonDialog
        {...dialog}
        open={open === 'reject'}
        title="Reject this account?"
        description="It is closed without being used. Whoever proposed it sees your reason."
        confirmLabel={LABELS.reject}
        reason="required"
        reasonLabel="Reason for rejecting"
        tone="error"
        action={rejectPayoutAccount}
        onSuccess={succeed('Account rejected')}
        fields={() => fields}
      />
      <ConfirmDialog
        {...dialog}
        open={open === 'withdraw'}
        title="Withdraw this account?"
        description="It is closed without being used. You can propose another one."
        confirmLabel={LABELS.withdraw}
        tone="error"
        action={withdrawPayoutAccount}
        onSuccess={succeed('Account withdrawn')}
      >
        {fields}
      </ConfirmDialog>
      <ConfirmDialog
        {...dialog}
        open={open === 'end'}
        title="Stop paying the member here?"
        description="No new payout goes there from now on. A payout that was approved already still does. To use it again, somebody has to propose it again."
        confirmLabel={LABELS.end}
        tone="error"
        action={endPayoutAccount}
        onSuccess={succeed('The account is no longer used')}
      >
        {fields}
      </ConfirmDialog>
    </>
  );
}
