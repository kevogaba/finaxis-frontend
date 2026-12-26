'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { focusRecordTitle } from '@/components/data-display/focus-record-title';
import NextLink from '@/components/navigation/next-link';
import { useToast } from '@/components/providers/toast-provider';
import type { FormAction } from '@/lib/api/action-result';
import { PROPOSE } from './draft-form-parts';
import type { DraftRef } from './use-draft-form';

interface DraftEntryActionsProps {
  draft: DraftRef;
  /** The entry's id, under the name the action reads it by. */
  entry: { field: string; id: string };
  /** What else the action needs. */
  sent?: Readonly<Record<string, string>>;
  /** What a reader calls it, in the buttons' names and the question. */
  name: string;
  /** Where it is edited; without it there is nothing to edit. */
  href?: string;
  /** Another way in, between Edit and Remove. */
  more?: ReactNode;
  remove: FormAction;
  /** The page that takes it off instead, where that needs more than a question. */
  removeHref?: string;
  /** What a reader is told once it is gone. */
  removed?: string;
  /** What removing it does. */
  description: string;
  contextOrganisationId?: string;
}

/** What a draft's author can do with one entry of a tab: edit it, or remove it once asked. */
export function DraftEntryActions({
  draft,
  entry,
  sent = {},
  name,
  href,
  more,
  remove,
  removeHref,
  removed: told = 'Removed from the application',
  description,
  contextOrganisationId,
}: DraftEntryActionsProps) {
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
      {href && (
        <Button
          size="small"
          variant="outlined"
          component={NextLink}
          href={href}
          aria-label={`Edit ${name}`}
        >
          Edit
        </Button>
      )}
      {more}
      {removeHref ? (
        <Button
          size="small"
          variant="outlined"
          color="error"
          component={NextLink}
          href={removeHref}
          aria-label={`Remove ${name}`}
        >
          Remove
        </Button>
      ) : (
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
      )}
      <ConfirmDialog
        open={open}
        tone="error"
        title={`Remove ${name}?`}
        description={description}
        confirmLabel={draft.proposes ? PROPOSE : 'Remove'}
        action={remove}
        contextOrganisationId={contextOrganisationId}
        onClose={() => {
          setOpen(false);
        }}
        onSuccess={() => {
          removed.current = true;
          setOpen(false);
          notify(told);
        }}
      >
        <input type="hidden" name="memberId" value={draft.memberId} />
        <input type="hidden" name="rowVersion" value={draft.rowVersion} />
        <input type="hidden" name={entry.field} value={entry.id} />
        {draft.proposes && <input type="hidden" name="proposes" value="1" />}
        {Object.entries(sent).map(([field, value]) => (
          <input key={field} type="hidden" name={field} value={value} />
        ))}
      </ConfirmDialog>
    </Box>
  );
}
