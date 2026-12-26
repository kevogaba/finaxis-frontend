'use client';

import { useState } from 'react';
import type { HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { askStatusChange } from '../status-actions';
import type { StatusKind } from '../status-query';
import { statusKindLabel } from '../status-rules';

const COPY: Record<StatusKind, { title: string; description: string }> = {
  SUSPEND: {
    title: 'Ask to suspend this member?',
    description:
      'They stay active until somebody else approves. A suspended member can’t use the society’s services, and is told that they are suspended, but not why.',
  },
  LIFT: {
    title: 'Ask to lift this suspension?',
    description: 'They stay suspended until somebody else approves.',
  },
  REACTIVATE: {
    title: 'Ask to reactivate this member?',
    description: 'They stay dormant until somebody else approves.',
  },
};

/** Asks for a status change, with the reason that whoever decides reads. */
export function StatusAskDialog({
  kind,
  open,
  member,
  contextOrganisationId,
  onClose,
}: {
  kind: StatusKind;
  open: boolean;
  member: { id: string; rowVersion: number };
  contextOrganisationId?: string;
  onClose: () => void;
}) {
  const notify = useToast();
  return (
    <ReasonDialog
      open={open}
      title={COPY[kind].title}
      description={COPY[kind].description}
      confirmLabel="Send request"
      reason="required"
      action={askStatusChange}
      contextOrganisationId={contextOrganisationId}
      fields={() => (
        <>
          <input type="hidden" name="memberId" value={member.id} />
          <input type="hidden" name="rowVersion" value={member.rowVersion} />
          <input type="hidden" name="kind" value={kind} />
        </>
      )}
      onClose={onClose}
      onSuccess={() => {
        onClose();
        notify(`Request sent: ${statusKindLabel(kind).toLowerCase()}`);
      }}
    />
  );
}

/** The status change this person could ask for, as an entry of the record's "More actions". */
export function useStatusAsk(
  kind: StatusKind | null,
  member: { id: string; rowVersion: number },
  contextOrganisationId?: string,
) {
  const [open, setOpen] = useState(false);
  const actions: HeaderAction[] = kind
    ? [
        {
          id: 'status',
          label: statusKindLabel(kind),
          onSelect: () => {
            setOpen(true);
          },
        },
      ]
    : [];
  return {
    actions,
    dialog: kind && (
      <StatusAskDialog
        kind={kind}
        open={open}
        member={member}
        contextOrganisationId={contextOrganisationId}
        onClose={() => {
          setOpen(false);
        }}
      />
    ),
  };
}
