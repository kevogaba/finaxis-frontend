import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Paper from '@mui/material/Paper';
import PublishedWithChangesOutlined from '@mui/icons-material/PublishedWithChangesOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { DescriptionList } from '@/components/data-display/description-list';
import { EmptyState } from '@/components/data-display/empty-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationCountry, getOrganisationTimeZone } from '@/lib/api/lookups';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatInstant } from '@/lib/format';
import { readPeople } from '@/modules/members/changes/change-people';
import { switchForOwn } from '@/modules/administration/settings/settings-service';
import {
  addsProvenNumber,
  changeActs,
  changeNote,
  changeViews,
  numbersToType,
  sectionList,
  takesFiles,
} from '@/modules/members/changes/change-rules';
import { getMemberChange } from '@/modules/members/changes/change-service';
import { inTheWay } from '@/modules/members/applications/readiness-rules';
import { ChangeActionsBar } from '@/modules/members/changes/components/change-actions-bar';
import { ChangeFilesTable } from '@/modules/members/changes/components/change-files-table';
import { ChangeSection } from '@/modules/members/changes/components/change-section';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';
import { holdsDocumentView } from '@/modules/members/record/documents-rules';
import { getMember } from '@/modules/members/record/member-record-service';

/** Never the member's name: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Member change' };

const EYEBROW = 'Members · Change';

/** One change to a member: what it does, the files that prove it, and the second person's decision. */
export default async function MemberChangePage({
  params,
}: {
  params: Promise<{ memberId: string; changeId: string }>;
}) {
  const { memberId, changeId } = await params;
  if (![memberId, changeId].every((id) => UUID_PATTERN.test(id))) notFound();
  const [member, read, timeZone, country, selected] = await Promise.all([
    load(getMember(memberId)),
    load(getMemberChange(memberId, changeId)),
    getOrganisationTimeZone(),
    getOrganisationCountry(),
    getCurrentContextProfile(),
  ]);
  if (selected.kind !== 'resolved') return null;
  if (!member.ok || !read.ok) {
    const problem = member.ok ? (read.ok ? null : read.problem) : member.problem;
    if (problem === null) return null;
    if (problem.code === 'resource_not_found') notFound();
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title="Member change" />
        <Paper>
          {problem.code === 'forbidden' ? (
            <ForbiddenState description="You don't have access to this member." />
          ) : (
            <MemberReadProblem problem={problem} />
          )}
        </Paper>
      </>
    );
  }

  const change = read.value;
  const { displayName, memberNumber, homeBranchId } = member.value;
  const { profile } = selected;
  const holder = permissionHolder(profile);
  const lacking = change.readiness && inTheWay(change.readiness);
  const own = change.status === 'PENDING' && change.proposedBy === profile.user_id;
  const [changes, verification] = await Promise.all([
    switchForOwn(own, 'member_changes', holder),
    switchForOwn(own && addsProvenNumber(change.values), 'identity_verification', holder),
  ]);
  const switches = { changes, verification };
  const possible = changeActs(change, homeBranchId, profile.user_id, holder, switches);
  const acts = possible.filter((act) => act !== 'approve' || lacking === null);
  const person = await readPeople([change.proposedBy, change.decidedBy], profile);
  const at = (iso: string) => {
    const when = formatInstant(iso, timeZone);
    return `${when.date} · ${when.time}`;
  };
  const views = change.values === null ? [] : changeViews(change.values);
  const declaresFiles = change.sections.includes('DOCUMENTS');
  return (
    <>
      <RecordHero
        back={{ href: `/members/${memberId}/changes`, label: 'Back to the member’s changes' }}
        avatar={{ kind: 'icon', icon: <PublishedWithChangesOutlined /> }}
        eyebrow={EYEBROW}
        title={displayName}
        subtitle={[memberNumber, sectionList(change.sections)].filter(Boolean).join(' · ')}
        status={<StatusChip value={change.status} />}
        actions={
          acts.length > 0 ? (
            <ChangeActionsBar
              change={{ id: change.id, memberId, rowVersion: change.rowVersion }}
              subject={displayName}
              acts={acts}
              numbers={numbersToType(change.values)}
              country={country}
              contextOrganisationId={selected.context.organization.id}
            />
          ) : undefined
        }
        note={changeNote(change, homeBranchId, profile.user_id, holder, switches)}
      />
      <PageStack>
        {lacking !== null && (
          <Alert severity="warning">
            This change can’t be approved yet. {lacking}
            {change.readiness?.requirements.some(({ section }) => section === 'DOCUMENTS') &&
              (own ? ' Add the files below.' : ' Who proposed it can add the files.')}
          </Alert>
        )}
        <SectionCard title="Change">
          <DescriptionList
            items={[
              { label: 'Proposed by', value: person(change.proposedBy) },
              { label: `Proposed (${timeZone})`, value: at(change.proposedAt) },
              ...(change.decidedBy && change.decidedAt
                ? [
                    { label: 'Closed by', value: person(change.decidedBy) },
                    { label: `Closed (${timeZone})`, value: at(change.decidedAt) },
                  ]
                : []),
              ...(change.decisionReason ? [{ label: 'Reason', value: change.decisionReason }] : []),
            ]}
          />
        </SectionCard>
        {change.values === null && (
          <Paper>
            <EmptyState
              title="What it changed is gone"
              description="This person's details were erased, and the change's with them."
            />
          </Paper>
        )}
        {views.map((view) => (
          <ChangeSection
            key={view.id}
            view={view}
            now={change.status === 'PENDING' ? 'Now' : 'Before'}
          />
        ))}
        {(declaresFiles || change.documents.length > 0) && (
          <ChangeFilesTable
            path={`/api/tenant/members/${memberId}/changes/${change.id}/documents`}
            files={change.documents}
            opensAll={holdsDocumentView(holder, homeBranchId)}
            addedOn={(iso) => formatInstant(iso, timeZone).date}
            edits={
              takesFiles(change, homeBranchId, profile.user_id, holder)
                ? {
                    memberId,
                    changeId: change.id,
                    rowVersion: change.rowVersion,
                    contextOrganisationId: selected.context.organization.id,
                  }
                : undefined
            }
          />
        )}
      </PageStack>
    </>
  );
}
