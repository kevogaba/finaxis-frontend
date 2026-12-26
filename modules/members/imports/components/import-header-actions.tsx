'use client';

import { useState } from 'react';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { approveImport, rejectImport, withdrawImport } from '../import-actions';
import type { ImportAct } from '../import-rules';

const LABELS: Record<ImportAct, string> = {
  approve: 'Approve',
  reject: 'Reject',
  withdraw: 'Withdraw',
};

/** The import's header actions: the decision of a second person, and its author's way back. */
export function ImportHeaderActions({
  batch,
  acts,
  contextOrganisationId,
}: {
  batch: { id: string; rowVersion: number; memberCount: number; flaggedCount: number };
  acts: readonly ImportAct[];
  contextOrganisationId?: string;
}) {
  const notify = useToast();
  const [open, setOpen] = useState<ImportAct | null>(null);
  const close = () => {
    setOpen(null);
  };
  const button = (act: ImportAct) =>
    acts.includes(act)
      ? {
          id: act,
          label: LABELS[act],
          onSelect: () => {
            setOpen(act);
          },
        }
      : undefined;
  const dialog = (act: ImportAct, done: string) => ({
    open: open === act,
    confirmLabel: LABELS[act],
    contextOrganisationId,
    fields: () => (
      <>
        <input type="hidden" name="importId" value={batch.id} />
        <input type="hidden" name="rowVersion" value={batch.rowVersion} />
      </>
    ),
    onClose: close,
    onSuccess: () => {
      close();
      notify(done);
    },
  });
  const reject = button('reject');
  const withdraw = button('withdraw');
  const { memberCount, flaggedCount } = batch;
  const added =
    memberCount === 1
      ? 'The one member in the file is added to the register, or nobody if the file no longer passes its check.'
      : `All ${memberCount.toLocaleString('en')} members in the file are added to the register, or none if the file no longer passes its check.`;
  const who = `${flaggedCount.toLocaleString('en')} of them`;
  const flagged =
    flaggedCount === 0
      ? ''
      : memberCount === 1
        ? ' They have warnings and need a KYC review.'
        : flaggedCount === 1
          ? ` ${who} has warnings and needs a KYC review.`
          : ` ${who} have warnings and need a KYC review.`;
  return (
    <>
      <HeaderActions
        subject="this import"
        primary={button('approve')}
        secondary={reject ?? withdraw}
        more={reject && withdraw ? [withdraw] : []}
      />
      <ReasonDialog
        {...dialog('approve', 'Import approved')}
        title="Add these members?"
        description={`${added}${flagged} This can't be undone.`}
        reason="none"
        action={approveImport}
      />
      <ReasonDialog
        {...dialog('reject', 'Import rejected')}
        title="Reject this import?"
        description="Nobody is added, and the uploaded copy of the file is destroyed. The reason is kept with the import."
        reason="required"
        tone="error"
        action={rejectImport}
      />
      <ReasonDialog
        {...dialog('withdraw', 'Import withdrawn')}
        title="Withdraw this import?"
        description="Nobody is added, and the uploaded copy of the file is destroyed. You can upload another file."
        reason="none"
        tone="error"
        action={withdrawImport}
      />
    </>
  );
}
