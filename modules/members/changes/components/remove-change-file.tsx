'use client';

import { DraftEntryActions } from '../../applications/components/draft-entry-actions';
import { removeChangeFile } from '../change-file-actions';

export interface ChangeFileRef {
  memberId: string;
  changeId: string;
  /** The change's version, not the member's. */
  rowVersion: number;
  contextOrganisationId?: string;
}

/** Takes one file off a change that waits. */
export function RemoveChangeFile({
  change: { memberId, changeId, rowVersion, contextOrganisationId },
  documentId,
  name,
}: {
  change: ChangeFileRef;
  documentId: string;
  name: string;
}) {
  return (
    <DraftEntryActions
      draft={{ memberId, rowVersion }}
      entry={{ field: 'documentId', id: documentId }}
      sent={{ changeId }}
      name={name}
      remove={removeChangeFile}
      removed="Removed from the change"
      description="The file is destroyed for good. The rest of the change stays."
      contextOrganisationId={contextOrganisationId}
    />
  );
}
