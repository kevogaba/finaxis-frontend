import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { SectionCard } from '@/components/data-display/section-card';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { changeFileTypes } from '../../changes/change-files';
import { ChangeFileForm } from '../../changes/components/change-file-form';
import { MemberReadProblem } from '../../record/components/member-read-problem';
import {
  documentHasDetails,
  documentLabel,
  documentTypeOptions,
} from '../../record/documents-rules';
import { getMemberDocuments } from '../../record/member-record-service';
import { documentDetails } from '../documents-schema';
import { DocumentDetailsForm, DocumentForm } from './document-form';
import { EditDraftPage } from './edit-draft-page';

interface EditDocumentPageProps {
  memberId: string;
  /** The document whose details to edit; a new one without it. */
  documentId?: string;
}

/** One document on a page of its own. */
export function EditDocumentPage({ memberId, documentId }: EditDocumentPageProps) {
  return (
    <EditDraftPage
      memberId={memberId}
      title={documentId ? 'Edit document details' : 'Add document'}
      proposable={documentId === undefined}
    >
      {async ({ member, contextOrganisationId, proposes }) => {
        const read = await load(getMemberDocuments(memberId));
        if (!read.ok) {
          return (
            <Paper>
              <MemberReadProblem problem={read.problem} />
            </Paper>
          );
        }
        const { documents, rowVersion } = read.value;
        if (proposes) {
          return (
            <SectionCard title="Document">
              <ChangeFileForm
                key={rowVersion}
                memberId={memberId}
                rowVersion={rowVersion}
                options={changeFileTypes(member.memberType)}
                held={documents}
                timeZone={await getOrganisationTimeZone()}
                backHref={`/members/${memberId}/documents`}
                contextOrganisationId={contextOrganisationId}
              />
            </SectionCard>
          );
        }
        const form = { draft: { memberId, rowVersion }, contextOrganisationId };
        if (documentId === undefined) {
          return (
            <SectionCard title="Document">
              <DocumentForm
                key={rowVersion}
                {...form}
                options={documentTypeOptions(member.memberType, documents)}
                recorded={documents.map(({ type }) => type)}
              />
            </SectionCard>
          );
        }
        const document = documents.find(({ id }) => id === documentId);
        if (!document || !documentHasDetails(document)) redirect(`/members/${memberId}/documents`);
        return (
          <SectionCard
            title={documentLabel(document.type)}
            description="To change the file, add the new one and remove this one."
          >
            <DocumentDetailsForm
              key={rowVersion}
              {...form}
              documentId={document.id}
              type={document.type}
              defaults={documentDetails(document)}
            />
          </SectionCard>
        );
      }}
    </EditDraftPage>
  );
}
