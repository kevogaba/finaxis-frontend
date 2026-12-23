'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import {
  approveAuthorityLimit,
  rejectAuthorityLimit,
  withdrawAuthorityLimit,
} from '../authority-limit-actions';
import type { DecisionKind, DecisionOffer } from '../authority-limit-decision-rules';

interface CopyFor {
  label: string;
  title: string;
  description: string;
  success: string;
}

const COPY: Record<DecisionKind, CopyFor> = {
  approve: {
    label: 'Approve',
    title: 'Approve this limit?',
    description:
      'It takes effect from its start date. It replaces the approved limit it follows, which ends the day before.',
    success: 'Limit approved',
  },
  reject: {
    label: 'Reject',
    title: 'Reject this limit?',
    description: 'It is closed without taking effect. The reason is kept on the record.',
    success: 'Limit rejected',
  },
  withdraw: {
    label: 'Withdraw',
    title: 'Withdraw this proposal?',
    description: 'It is closed without taking effect. The proposer can propose it again.',
    success: 'Proposal withdrawn',
  },
};

/** Approve and withdraw confirm; reject asks for its reason (ReasonDialog, AGENTS.md). */
const CONFIRMED: readonly DecisionKind[] = ['approve', 'withdraw'];
const ACTIONS = {
  approve: approveAuthorityLimit,
  reject: rejectAuthorityLimit,
  withdraw: withdrawAuthorityLimit,
} as const;

interface AuthorityLimitDecisionActionsProps {
  limitId: string;
  /** From `decisionOffers`: only what the caller may take, each disabled with its reason. */
  offers: readonly DecisionOffer[];
  /** The organisation the record rendered for (I2): sent so a stale submit is refused. */
  contextOrganisationId?: string;
}

/**
 * The record's decisions on a PENDING limit. A blocked one stays visible, disabled, with its reason
 * under it (the record's own text, not a tooltip, since a disabled button takes no focus).
 */
export function AuthorityLimitDecisionActions({
  limitId,
  offers,
  contextOrganisationId,
}: AuthorityLimitDecisionActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<DecisionKind | null>(null);
  // Each distinct reason is said once, under the buttons it explains (both decisions share one).
  const reasonIds = new Map<string, string>();
  for (const offer of offers) {
    if (offer.reason !== null && !reasonIds.has(offer.reason)) {
      reasonIds.set(offer.reason, `decision-reason-${reasonIds.size}`);
    }
  }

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
          onClose={() => {
            setOpen(null);
          }}
          onSuccess={() => {
            setOpen(null);
            notify(COPY[kind].success);
          }}
        >
          <input type="hidden" name="limitId" value={limitId} />
        </ConfirmDialog>
      ))}
      <ReasonDialog
        open={open === 'reject'}
        title={COPY.reject.title}
        description={COPY.reject.description}
        confirmLabel={COPY.reject.label}
        reason="required"
        reasonLabel="Reason for rejecting"
        tone="error"
        action={ACTIONS.reject}
        contextOrganisationId={contextOrganisationId}
        onClose={() => {
          setOpen(null);
        }}
        onSuccess={() => {
          setOpen(null);
          notify(COPY.reject.success);
        }}
        fields={() => <input type="hidden" name="limitId" value={limitId} />}
      />
    </Box>
  );
}
