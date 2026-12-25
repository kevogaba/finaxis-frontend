'use client';

import type { ReactNode } from 'react';
import { removeDocument } from '../application-actions';
import { DraftEntryActions } from './draft-entry-actions';
import type { DraftRef } from './use-draft-form';

/** What a draft's author can do with one document on the tab, beside downloading it. */
export function DocumentActions({
  draft,
  documentId,
  name,
  hasDetails,
  download,
  contextOrganisationId,
}: {
  draft: DraftRef;
  documentId: string;
  name: string;
  /** Whether it has a date or a reference to edit. */
  hasDetails: boolean;
  download: ReactNode;
  contextOrganisationId?: string;
}) {
  return (
    <DraftEntryActions
      draft={draft}
      entry={{ field: 'documentId', id: documentId }}
      name={name}
      href={hasDetails ? `/members/${draft.memberId}/edit/documents/${documentId}` : undefined}
      more={download}
      remove={removeDocument}
      description="The file is destroyed for good. To correct a mistake, add the right file as well."
      contextOrganisationId={contextOrganisationId}
    />
  );
}
