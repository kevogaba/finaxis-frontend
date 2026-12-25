'use client';

import { useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { focusRecordTitle } from '@/components/data-display/focus-record-title';
import NextLink from '@/components/navigation/next-link';
import { useToast } from '@/components/providers/toast-provider';
import { removeRelatedParty } from '../application-actions';
import type { DraftRef } from './use-draft-form';

interface RelatedPartyActionsProps {
  draft: DraftRef;
  partyId: string;
  name: string;
  /** Where this person is edited. */
  href: string;
  nominee: boolean;
  contextOrganisationId?: string;
}

/** What a draft's author can do with one person on the tab. */
export function RelatedPartyActions({
  draft,
  partyId,
  name,
  href,
  nominee,
  contextOrganisationId,
}: RelatedPartyActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState(false);
  // The row goes with its button, so the focus moves to the record's title.
  const removed = useRef(false);
  useEffect(() => {
    const done = removed;
    return () => {
      if (done.current) focusRecordTitle();
    };
  }, []);
  return (
    <Box sx={{ display: 'flex', gap: 2, justifyContent: 'flex-end' }}>
      <Button
        size="small"
        variant="outlined"
        component={NextLink}
        href={href}
        aria-label={`Edit ${name}`}
      >
        Edit
      </Button>
      {nominee && (
        <Button
          size="small"
          variant="outlined"
          component={NextLink}
          href={`${href}/share`}
          aria-label={`Edit share and contact of ${name}`}
          sx={{ whiteSpace: 'nowrap' }}
        >
          Edit share
        </Button>
      )}
      <Button
        size="small"
        variant="outlined"
        color="error"
        aria-label={`Remove ${name}`}
        onClick={() => {
          setOpen(true);
        }}
      >
        Remove
      </Button>
      <ConfirmDialog
        open={open}
        tone="error"
        title={`Remove ${name}?`}
        description={
          nominee
            ? 'They are taken off this application, and their share with them.'
            : 'They are taken off this application.'
        }
        confirmLabel="Remove"
        action={removeRelatedParty}
        contextOrganisationId={contextOrganisationId}
        onClose={() => {
          setOpen(false);
        }}
        onSuccess={() => {
          removed.current = true;
          setOpen(false);
          notify('Removed from the application');
        }}
      >
        <input type="hidden" name="memberId" value={draft.memberId} />
        <input type="hidden" name="rowVersion" value={draft.rowVersion} />
        <input type="hidden" name="partyId" value={partyId} />
      </ConfirmDialog>
    </Box>
  );
}
