'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import {
  approveClosure,
  cancelClosure,
  rejectClosure,
  withdrawClosure,
} from '../business-calendar-actions';
import type { ClosureDecisionKind } from '../business-calendar-decision-rules';

interface CopyFor {
  label: string;
  title: string;
  description: string;
  success: string;
  /** The reason field's label, for a decision that takes a reason. */
  reasonLabel?: string;
}

const COPY: Record<ClosureDecisionKind, CopyFor> = {
  approve: {
    label: 'Approve',
    title: 'Approve this closure?',
    description:
      'The institution or branch will be closed on that day. It can be cancelled before then.',
    success: 'Closure approved',
  },
  reject: {
    label: 'Reject',
    title: 'Reject this closure?',
    description: 'It is closed without closing the day. The reason is kept on the record.',
    success: 'Closure rejected',
    reasonLabel: 'Reason for rejecting',
  },
  withdraw: {
    label: 'Withdraw',
    title: 'Withdraw this proposal?',
    description: 'It is closed without closing the day. You can propose it again.',
    success: 'Proposal withdrawn',
  },
  cancel: {
    label: 'Cancel closure',
    title: 'Cancel this closure?',
    description: 'The day opens again. The reason is kept on the record.',
    success: 'Closure cancelled',
    reasonLabel: 'Reason for cancelling',
  },
};

/** Approve and withdraw confirm; reject and cancel ask for their reason (ReasonDialog, AGENTS.md). */
const CONFIRMED: readonly ClosureDecisionKind[] = ['approve', 'withdraw'];
const REASONED: readonly ClosureDecisionKind[] = ['reject', 'cancel'];
const ACTIONS = {
  approve: approveClosure,
  reject: rejectClosure,
  withdraw: withdrawClosure,
  cancel: cancelClosure,
} as const;

interface BusinessCalendarDecisionActionsProps {
  closureId: string;
  /** The page's title. */
  subject: string;
  /** What is open to the caller now (`openClosureDecisions`). */
  decisions: readonly ClosureDecisionKind[];
  /** The organisation the record rendered for (I2): sent so a stale submit is refused. */
  contextOrganisationId?: string;
}

/** The closure record's header actions (docs/ui-patterns.md). */
export function BusinessCalendarDecisionActions({
  closureId,
  subject,
  decisions,
  contextOrganisationId,
}: BusinessCalendarDecisionActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<ClosureDecisionKind | null>(null);
  const close = () => {
    setOpen(null);
  };

  const items = decisions.map((id) => ({
    id,
    label: COPY[id].label,
    danger: id === 'cancel',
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
          onClose={close}
          onSuccess={() => {
            setOpen(null);
            notify(COPY[kind].success);
          }}
        >
          <input type="hidden" name="closureId" value={closureId} />
        </ConfirmDialog>
      ))}
      {REASONED.map((kind) => (
        <ReasonDialog
          key={kind}
          open={open === kind}
          title={COPY[kind].title}
          description={COPY[kind].description}
          confirmLabel={COPY[kind].label}
          reason="required"
          // The Server Action checks 1 to 500 code points (closureReasonSchema); a UTF-16 maxLength
          // would cut a supplementary character, so the field sends neither attribute.
          reasonMinLength={null}
          reasonMaxLength={null}
          reasonLabel={COPY[kind].reasonLabel ?? 'Reason'}
          tone="error"
          action={ACTIONS[kind]}
          contextOrganisationId={contextOrganisationId}
          onClose={close}
          onSuccess={() => {
            setOpen(null);
            notify(COPY[kind].success);
          }}
          fields={() => <input type="hidden" name="closureId" value={closureId} />}
        />
      ))}
    </>
  );
}
