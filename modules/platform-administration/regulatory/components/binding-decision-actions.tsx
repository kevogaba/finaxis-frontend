'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { approveRegulatoryBinding, rejectRegulatoryBinding } from '../binding-actions';
import type { BindingOffer } from '../binding-rules';

interface DecisionCopy {
  label: string;
  title: string;
  description: string;
  success: string;
}

const COPY: Record<BindingOffer['kind'], DecisionCopy> = {
  approve: {
    label: 'Approve',
    title: 'Approve this pack?',
    description:
      'The institution takes this pack from its start date. A pack it held before ends the day before.',
    success: 'Pack approved',
  },
  reject: {
    label: 'Reject',
    title: 'Reject this pack?',
    description: 'The institution stays on its current pack. The reason is kept on the record.',
    success: 'Pack rejected',
  },
};

interface BindingDecisionActionsProps {
  tenantId: string;
  bindingId: string;
  /** From `bindingOffers`: only what the caller may take, each disabled with its reason. */
  offers: readonly BindingOffer[];
  /** The organisation the page rendered for (I2): sent so a stale submit is refused. */
  contextOrganisationId?: string;
}

/**
 * The decisions on a pending binding. A blocked one stays visible, disabled, with its reason under
 * the buttons (a disabled button takes no focus, so the reason is text, not a tooltip).
 */
export function BindingDecisionActions({
  tenantId,
  bindingId,
  offers,
  contextOrganisationId,
}: BindingDecisionActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<BindingOffer['kind'] | null>(null);
  const reason = offers.find((offer) => offer.reason !== null)?.reason ?? null;
  const reasonId = `binding-decision-reason-${bindingId}`;
  const close = () => {
    setOpen(null);
  };
  const fields = () => (
    <>
      <input type="hidden" name="tenantId" value={tenantId} />
      <input type="hidden" name="bindingId" value={bindingId} />
    </>
  );

  return (
    <Box sx={{ display: 'grid', gap: 1, justifyItems: 'end' }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 1 }}>
        {offers.map((offer) => (
          <Button
            key={offer.kind}
            size="small"
            variant={offer.kind === 'approve' ? 'contained' : 'outlined'}
            color={offer.kind === 'reject' ? 'error' : 'primary'}
            disabled={!offer.enabled}
            aria-describedby={offer.reason === null ? undefined : reasonId}
            onClick={() => {
              setOpen(offer.kind);
            }}
          >
            {COPY[offer.kind].label}
          </Button>
        ))}
      </Box>
      {reason !== null && (
        <Typography id={reasonId} variant="caption" sx={{ color: 'text.secondary' }}>
          {reason}
        </Typography>
      )}
      <ConfirmDialog
        open={open === 'approve'}
        title={COPY.approve.title}
        description={COPY.approve.description}
        confirmLabel={COPY.approve.label}
        tone="primary"
        action={approveRegulatoryBinding}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={() => {
          setOpen(null);
          notify(COPY.approve.success);
        }}
      >
        {fields()}
      </ConfirmDialog>
      <ReasonDialog
        open={open === 'reject'}
        title={COPY.reject.title}
        description={COPY.reject.description}
        confirmLabel={COPY.reject.label}
        reason="required"
        // The Server Action checks 1 to 500 code points (bindingReasonSchema); a UTF-16 maxLength would
        // cut a supplementary character, so the field sends neither attribute.
        reasonMinLength={null}
        reasonMaxLength={null}
        reasonLabel="Reason for rejecting"
        tone="error"
        action={rejectRegulatoryBinding}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={() => {
          setOpen(null);
          notify(COPY.reject.success);
        }}
        fields={fields}
      />
    </Box>
  );
}
