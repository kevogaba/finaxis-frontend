'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { approveOverride, rejectOverride, withdrawOverride } from '../override-actions';
import type { OverrideAct } from '../override-rules';

const LABELS: Record<OverrideAct, string> = {
  approve: 'Approve',
  reject: 'Reject',
  withdraw: 'Withdraw',
};

/** The header actions of a request to end a day anyway. */
export function OverrideActions({
  overrideId,
  day,
  acts,
  othersEnd,
  contextOrganisationId,
}: {
  overrideId: string;
  /** Such as "7 September 2026". */
  day: string;
  acts: readonly OverrideAct[];
  /** Whether whoever approves can't be the one who ends the day. */
  othersEnd: boolean;
  contextOrganisationId: string;
}) {
  const notify = useToast();
  const [open, setOpen] = useState<OverrideAct | null>(null);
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
  const primary = items.find(({ id }) => id === 'approve');
  const [secondary, ...more] = items.filter((item) => item !== primary);
  const idField = <input type="hidden" name="overrideId" value={overrideId} />;
  const dialog = { contextOrganisationId, onClose: close };
  return (
    <>
      <HeaderActions subject={day} primary={primary} secondary={secondary} more={more} />
      <ConfirmDialog
        {...dialog}
        open={open === 'approve'}
        title={`Let ${day} end?`}
        description={`It may then end with the things listed here unfinished, and nothing else.${
          othersEnd ? ' A colleague ends it, not you.' : ''
        }`}
        confirmLabel={LABELS.approve}
        tone="primary"
        action={approveOverride}
        onSuccess={succeed('The day may now end')}
      >
        {idField}
      </ConfirmDialog>
      <ReasonDialog
        {...dialog}
        open={open === 'reject'}
        title="Reject this request?"
        description="The day stays open until everything is done, or somebody asks again. The person who asked sees your reason."
        confirmLabel={LABELS.reject}
        reason="required"
        tone="error"
        action={rejectOverride}
        onSuccess={succeed('Request rejected')}
        fields={() => idField}
      />
      <ConfirmDialog
        {...dialog}
        open={open === 'withdraw'}
        title="Withdraw this request?"
        description="The day stays open. You can ask again."
        confirmLabel={LABELS.withdraw}
        tone="error"
        action={withdrawOverride}
        onSuccess={succeed('Request withdrawn')}
      >
        {idField}
      </ConfirmDialog>
    </>
  );
}
