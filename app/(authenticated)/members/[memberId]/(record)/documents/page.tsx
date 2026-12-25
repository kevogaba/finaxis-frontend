import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { formatInstant } from '@/lib/format';
import { DocumentActions } from '@/modules/members/applications/components/document-actions';
import { editingFor } from '@/modules/members/applications/draft-access';
import { FileDownload } from '@/modules/members/record/components/file-download';
import { DocumentsTable } from '@/modules/members/record/components/documents-table';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';
import type { MemberDocument } from '@/modules/members/record/documents-contract';
import {
  documentHasDetails,
  documentLabel,
  documentName,
  holdsDocumentView,
  replacesDocument,
} from '@/modules/members/record/documents-rules';
import { getMember, getMemberDocuments } from '@/modules/members/record/member-record-service';

const NEEDS_ACCESS =
  "You can download the photo and the signature. The other documents need access your role doesn't include.";

const REFUSALS = {
  forbidden: "You don't have access to this document.",
  resource_not_found: 'This document was replaced or removed. Reload the page.',
  'document_store.integrity_failed': 'The stored file is damaged. Ask your administrator.',
};

export default async function MemberDocumentsPage({
  params,
}: {
  params: Promise<{ memberId: string }>;
}) {
  const { memberId } = await params;
  const [member, read, timeZone, selected] = await Promise.all([
    load(getMember(memberId)), // cached: the layout's read
    load(getMemberDocuments(memberId)),
    getOrganisationTimeZone(),
    getCurrentContextProfile(),
  ]);
  if (!member.ok) return null; // the layout renders the failure
  if (!read.ok) {
    return (
      <Paper>
        <MemberReadProblem problem={read.problem} />
      </Paper>
    );
  }
  const { documents, rowVersion } = read.value;
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const editing = editingFor(member.value, resolved?.profile);
  // A member's documents are changed by adding to them: a new one takes the place of the old.
  const editable = editing?.proposes === false;
  const opensAll = holdsDocumentView(holder, member.value.homeBranchId);
  const addedOn = ({ uploadedAt }: MemberDocument) => formatInstant(uploadedAt, timeZone).date;
  const rowActions = (document: MemberDocument) => {
    const name = documentName(document, documents, addedOn(document));
    const download =
      opensAll || replacesDocument(document.type) ? (
        <FileDownload
          refusals={REFUSALS}
          path={`/api/tenant/members/${memberId}/documents/${document.id}`}
          name={name}
          fileName={documentLabel(document.type).toLowerCase().replaceAll(' ', '-')}
        />
      ) : null;
    return editable ? (
      <DocumentActions
        draft={{ memberId, rowVersion }}
        documentId={document.id}
        name={name}
        hasDetails={documentHasDetails(document)}
        download={download}
        contextOrganisationId={resolved?.context.organization.id}
      />
    ) : (
      download
    );
  };
  return (
    <SectionCard
      title="Documents"
      description={
        opensAll || documents.every(({ type }) => replacesDocument(type)) ? undefined : NEEDS_ACCESS
      }
      actions={
        editing && (
          <Button
            component={NextLink}
            href={`/members/${memberId}/edit/documents/new`}
            variant="outlined"
            sx={{ minHeight: 44 }}
          >
            Add document
          </Button>
        )
      }
    >
      {documents.length === 0 ? (
        <EmptyState
          title="No documents"
          description="A photo, a signature, and copies of what was shown."
        />
      ) : (
        <DocumentsTable
          documents={documents}
          addedOn={addedOn}
          seesReferences={editable || opensAll}
          rowActions={rowActions}
        />
      )}
    </SectionCard>
  );
}
