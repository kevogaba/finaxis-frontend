import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { UUID_PATTERN } from '@/lib/api/wire';
import { changeFileTypes } from '@/modules/members/changes/change-files';
import { changeHref } from '@/modules/members/changes/change-query';
import { takesFiles } from '@/modules/members/changes/change-rules';
import { getMemberChange } from '@/modules/members/changes/change-service';
import { ChangeFileForm } from '@/modules/members/changes/components/change-file-form';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';
import { getMember, getMemberDocuments } from '@/modules/members/record/member-record-service';

/** Never the member's name: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Add document to a change' };

/** One more document for a change that waits, by who proposed it. */
export default async function AddChangeDocumentPage({
  params,
}: {
  params: Promise<{ memberId: string; changeId: string }>;
}) {
  const { memberId, changeId } = await params;
  if (![memberId, changeId].every((id) => UUID_PATTERN.test(id))) notFound();
  const [member, change, held, timeZone, selected] = await Promise.all([
    load(getMember(memberId)),
    load(getMemberChange(memberId, changeId)),
    load(getMemberDocuments(memberId)),
    getOrganisationTimeZone(),
    getCurrentContextProfile(),
  ]);
  if (selected.kind !== 'resolved') return null;
  const problem = [member, change, held].flatMap((read) => (read.ok ? [] : [read.problem]))[0];
  if (problem?.code === 'resource_not_found') notFound();
  const allowed =
    member.ok &&
    change.ok &&
    takesFiles(
      change.value,
      member.value.homeBranchId,
      selected.profile.user_id,
      permissionHolder(selected.profile),
    );
  return (
    <>
      <PageHeader
        eyebrow={`Members · Change${member.ok ? ` · ${member.value.displayName}` : ''}`}
        title="Add document"
        description="It joins the member's documents when a second person approves the change."
      />
      <PageStack>
        {problem || !member.ok || !change.ok || !held.ok ? (
          <Paper>{problem && <MemberReadProblem problem={problem} />}</Paper>
        ) : allowed ? (
          <SectionCard title="Document">
            <ChangeFileForm
              key={change.value.rowVersion}
              memberId={memberId}
              change={{ id: changeId }}
              rowVersion={change.value.rowVersion}
              options={changeFileTypes(member.value.memberType)}
              held={held.value.documents}
              timeZone={timeZone}
              backHref={changeHref(memberId, changeId)}
              contextOrganisationId={selected.context.organization.id}
            />
          </SectionCard>
        ) : (
          <Paper>
            <ForbiddenState
              title="Documents can't be added here"
              description="Only the person who proposed the change adds documents, at the member's branch, and only while it waits for a decision."
            />
          </Paper>
        )}
      </PageStack>
    </>
  );
}
