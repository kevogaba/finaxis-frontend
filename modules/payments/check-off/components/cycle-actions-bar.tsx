'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { useToast } from '@/components/providers/toast-provider';
import { closeMonth } from '../cycle-actions';
import { makeListPath, type CycleAct } from '../cycle-rules';
import { newRemittancePath } from '../remittance-rules';

/** The header actions of a month of an employer. */
export function CycleActions({
  cycleId,
  subject,
  acts,
  imports,
  answered,
  contextOrganisationId,
}: {
  cycleId: string;
  /** Such as "Greenfield County, December 2026". */
  subject: string;
  acts: readonly CycleAct[];
  /** Whether what the employer deducted can be imported now. */
  imports: boolean;
  /** Whether the employer sent a file before, so that another one is the exception. */
  answered: boolean;
  contextOrganisationId: string;
}) {
  const notify = useToast();
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
  };
  const actions: Record<CycleAct, HeaderAction> = {
    make: { id: 'make', label: 'Make the list', href: makeListPath(cycleId) },
    remake: { id: 'remake', label: 'Make the list again', href: makeListPath(cycleId) },
    close: {
      id: 'close',
      label: 'Close the month',
      danger: true,
      onSelect: () => {
        setOpen(true);
      },
    },
  };
  const importFile: HeaderAction = {
    id: 'import',
    label: 'Import what they deducted',
    href: newRemittancePath(cycleId),
  };
  return (
    <>
      <HeaderActions
        subject={subject}
        primary={acts.includes('make') ? actions.make : imports && !answered ? importFile : null}
        more={[
          ...(imports && answered ? [importFile] : []),
          ...acts.filter((act) => act !== 'make').map((act) => actions[act]),
        ]}
      />
      <ConfirmDialog
        open={open}
        title="Close the month?"
        description={`${subject}. No list and no file of the employer is taken for it afterwards. This can’t be undone.`}
        confirmLabel="Close the month"
        action={closeMonth}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={() => {
          close();
          notify('Month closed');
        }}
      >
        <input type="hidden" name="cycleId" value={cycleId} />
      </ConfirmDialog>
    </>
  );
}
