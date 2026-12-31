'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions } from '@/components/data-display/header-actions';
import { useToast } from '@/components/providers/toast-provider';
import { changeInstruction } from '../instruction-actions';
import type { InstructionStatus } from '../instruction-contract';
import { actsOn, INSTRUCTION_ACTS, type InstructionAct } from '../instruction-rules';

/** Pauses an instruction, starts it again or ends it, from its page. */
export function InstructionActionsBar({
  accountId,
  instructionId,
  status,
  contextOrganisationId,
}: {
  accountId: string;
  instructionId: string;
  status: InstructionStatus;
  contextOrganisationId: string;
}) {
  const notify = useToast();
  const [asking, setAsking] = useState<InstructionAct | null>(null);
  const [first, last] = actsOn(status).map((act) => ({
    id: act,
    label: INSTRUCTION_ACTS[act].label,
    danger: act === 'end',
    onSelect: () => {
      setAsking(act);
    },
  }));
  const close = () => {
    setAsking(null);
  };
  const words = asking && INSTRUCTION_ACTS[asking];
  return (
    <>
      <HeaderActions
        subject="this instruction"
        primary={status === 'PAUSED' ? first : null}
        secondary={status === 'PAUSED' ? null : first}
        more={last ? [last] : []}
      />
      {words && (
        <ConfirmDialog
          open
          title={words.title}
          description={words.text}
          confirmLabel={words.label}
          tone={asking === 'end' ? 'error' : 'primary'}
          action={changeInstruction}
          contextOrganisationId={contextOrganisationId}
          onClose={close}
          onSuccess={() => {
            close();
            notify(words.done);
          }}
        >
          <input type="hidden" name="accountId" value={accountId} />
          <input type="hidden" name="instructionId" value={instructionId} />
          <input type="hidden" name="act" value={asking} />
        </ConfirmDialog>
      )}
    </>
  );
}
