'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import {
  approveClosure,
  cancelClosure,
  rejectClosure,
  withdrawClosure,
} from '../business-calendar-actions';
import type {
  ClosureDecisionKind,
  ClosureDecisionOffer,
} from '../business-calendar-decision-rules';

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
  /** From `closureDecisionOffers`: only what the caller may take, each disabled with its reason. */
  offers: readonly ClosureDecisionOffer[];
  /** The organisation the record rendered for (I2): sent so a stale submit is refused. */
  contextOrganisationId?: string;
}

/**
 * The record's decisions on a closure. A blocked one stays visible, disabled, with its reason under
 * it (the record's own text, not a tooltip, since a disabled button takes no focus).
 */
export function BusinessCalendarDecisionActions({
  closureId,
  offers,
  contextOrganisationId,
}: BusinessCalendarDecisionActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<ClosureDecisionKind | null>(null);
  // Each distinct reason is said once, under the buttons it explains (both decisions share one).
  const reasonIds = new Map<string, string>();
  for (const offer of offers) {
    if (offer.reason !== null && !reasonIds.has(offer.reason)) {
      reasonIds.set(offer.reason, `decision-reason-${reasonIds.size}`);
    }
  }
  const close = () => {
    setOpen(null);
  };

  return (
    <Box sx={{ p: 4.5, display: 'grid', gap: 2 }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
        {offers.map((offer, index) => (
          <Button
            key={offer.kind}
            variant={index === 0 && offer.enabled ? 'contained' : 'outlined'}
            color={offer.kind === 'reject' ? 'error' : 'primary'}
            disabled={!offer.enabled}
            aria-describedby={offer.reason === null ? undefined : reasonIds.get(offer.reason)}
            onClick={() => {
              setOpen(offer.kind);
            }}
          >
            {COPY[offer.kind].label}
          </Button>
        ))}
      </Box>
      {[...reasonIds].map(([reason, id]) => (
        <Typography
          key={id}
          id={id}
          variant="caption"
          sx={{ display: 'block', color: 'text.secondary', textAlign: 'right' }}
        >
          {reason}
        </Typography>
      ))}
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
    </Box>
  );
}
