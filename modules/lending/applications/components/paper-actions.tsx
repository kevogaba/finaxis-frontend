'use client';

import { DraftEntryActions } from '@/modules/members/applications/components/draft-entry-actions';
import { FileDownload } from '@/modules/members/record/components/file-download';
import { removePaper } from '../application-actions';
import { paperFilePath } from '../application-rules';

const REFUSALS = {
  forbidden: "You don't have permission to open this paper.",
  resource_not_found: 'This paper is gone. Reload the page.',
  'document_store.integrity_failed':
    "This file was damaged and can't be opened. Tell your administrator.",
};

/** What a reader can do with one paper: open it, and take it off a draft of their own. */
export function PaperActions({
  applicationId,
  memberId,
  rowVersion,
  documentId,
  name,
  opens,
  removes,
  contextOrganisationId,
}: {
  applicationId: string;
  memberId: string;
  rowVersion: number;
  documentId: string;
  name: string;
  opens: boolean;
  removes: boolean;
  contextOrganisationId: string;
}) {
  const download = opens ? (
    <FileDownload
      path={paperFilePath(applicationId, documentId)}
      name={name}
      fileName={name.toLowerCase().replaceAll(/[^a-z]+/g, '-')}
      refusals={REFUSALS}
    />
  ) : null;
  if (!removes) return download;
  return (
    <DraftEntryActions
      draft={{ memberId, rowVersion }}
      entry={{ field: 'documentId', id: documentId }}
      sent={{ applicationId }}
      name={name}
      more={download}
      remove={removePaper}
      description="The file is destroyed for good. To correct a mistake, add the right file as well."
      contextOrganisationId={contextOrganisationId}
    />
  );
}
