'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { approveRegulatoryBinding, rejectRegulatoryBinding } from '../binding-actions';

type Decision = 'approve' | 'reject';

interface DecisionCopy {
  label: string;
  title: string;
  description: string;
  success: string;
}

const COPY: Record<Decision, DecisionCopy> = {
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
  /** The organisation the page rendered for (I2): sent so a stale submit is refused. */
  contextOrganisationId?: string;
}

/** The decisions on a pending binding, in its row: rendered only when `bindingDecision` is open. */
export function BindingDecisionActions({
  tenantId,
  bindingId,
  contextOrganisationId,
}: BindingDecisionActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<Decision | null>(null);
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
    <>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 1 }}>
        {(['approve', 'reject'] as const).map((kind) => (
          <Button
            key={kind}
            size="small"
            variant={kind === 'approve' ? 'contained' : 'outlined'}
            color={kind === 'reject' ? 'error' : 'primary'}
            onClick={() => {
              setOpen(kind);
            }}
          >
            {COPY[kind].label}
          </Button>
        ))}
      </Box>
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
    </>
  );
}
