'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions } from '@/components/data-display/header-actions';
import { useToast } from '@/components/providers/toast-provider';
import { retireFileLayout } from '../file-layout-actions';

/** Retires a layout, from its record. */
export function RetireLayoutAction({
  layoutId,
  name,
  contextOrganisationId,
}: {
  layoutId: string;
  name: string;
  contextOrganisationId: string;
}) {
  const notify = useToast();
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
  };
  return (
    <>
      <HeaderActions
        subject={name}
        secondary={{
          id: 'retire',
          label: 'Retire',
          danger: true,
          onSelect: () => {
            setOpen(true);
          },
        }}
      />
      <ConfirmDialog
        open={open}
        title="Retire this layout?"
        description="It can't be chosen for a bank account, a float or an employer any more, and it can't be brought back."
        confirmLabel="Retire"
        tone="error"
        action={retireFileLayout}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={() => {
          close();
          notify('Layout retired');
        }}
      >
        <input type="hidden" name="layoutId" value={layoutId} />
      </ConfirmDialog>
    </>
  );
}
