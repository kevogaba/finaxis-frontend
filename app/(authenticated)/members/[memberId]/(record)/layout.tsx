import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { HeaderActions } from '@/components/data-display/header-actions';
import { RecordHero } from '@/components/data-display/record-hero';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { StatusChip } from '@/components/data-display/status-chip';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getBranchIndex } from '@/lib/api/lookups';
import { UUID_PATTERN } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';
import {
  DRAFT_NOTE,
  isErased,
  nextDraftSection,
  recordBack,
  sectionAction,
  showsRelatedParties,
} from '@/modules/members/applications/application-rules';
import { readDraftEditBlock, readDraftSections } from '@/modules/members/applications/draft-access';
import { recordsDataRequests } from '@/modules/members/data-requests/request-rules';
import { getMember, getMemberRelatedParties } from '@/modules/members/record/member-record-service';
import {
  hasNextOfKin,
  isIndividual,
  memberTypeLabel,
} from '@/modules/members/register/member-rules';

/** Never the member's name: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Member record' };

interface MemberRecordLayoutProps {
  children: ReactNode;
  params: Promise<{ memberId: string }>;
}

/** Record shell: the member is read once here; each tab reads its own data. */
export default async function MemberRecordLayout({ children, params }: MemberRecordLayoutProps) {
  const { memberId } = await params;
  if (!UUID_PATTERN.test(memberId)) notFound();
  const [member, branches, selected] = await Promise.all([
    load(getMember(memberId)),
    getBranchIndex(),
    getCurrentContextProfile(),
  ]);

  if (!member.ok) {
    if (member.problem.code === 'resource_not_found') notFound();
    return (
      <>
        <PageHeader eyebrow="Members · Member record" title="Member record" />
        <Paper>
          {/* A branch-scoped reader gets 403, never 404, for a member they can't reach. */}
          {member.problem.code === 'forbidden' ? (
            <ForbiddenState description="You don't have access to this member." />
          ) : (
            <MemberReadProblem problem={member.problem} />
          )}
        </Paper>
      </>
    );
  }

  const record = member.value;
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const block = await readDraftEditBlock(record, holder);
  const next = block === null ? nextDraftSection(await readDraftSections(record)) : null;
  const base = `/members/${memberId}`;
  const records = recordsDataRequests(holder) && !isErased(record);
  const individual = isIndividual(record.memberType);
  const kin = hasNextOfKin(record.memberType)
    ? null
    : await load(getMemberRelatedParties(memberId));
  return (
    <>
      <RecordHero
        back={recordBack(record.status)}
        avatar={
          individual
            ? { kind: 'person', name: record.displayName }
            : { kind: 'icon', icon: <GroupsOutlinedIcon /> }
        }
        eyebrow="Members · Member record"
        title={record.displayName}
        subtitle={[
          record.memberNumber,
          memberTypeLabel(record.memberType),
          branches.get(record.homeBranchId)?.name ?? `Branch ${shortId(record.homeBranchId)}`,
        ]
          .filter(Boolean)
          .join(' · ')}
        status={<StatusChip value={record.status} />}
        actions={
          (next !== null || records) && (
            <HeaderActions
              subject={record.displayName}
              primary={next && { id: next.id, label: sectionAction(next).full, href: next.href }}
              more={
                records
                  ? [
                      {
                        id: 'data-request',
                        label: 'Record a data request',
                        href: `${base}/data-requests/new`,
                      },
                    ]
                  : []
              }
            />
          )
        }
        note={block ? DRAFT_NOTE[block] : undefined}
      />
      <RecordTabs
        label="Member record sections"
        tabs={[
          { href: base, label: 'Overview' },
          { href: `${base}/addresses`, label: 'Addresses' },
          { href: `${base}/identity`, label: 'Identity and contacts' },
          // Only a person has an employer, and signs for themselves.
          individual
            ? { href: `${base}/employment`, label: 'Employment' }
            : { href: `${base}/signatories`, label: 'Signatories' },
          ...(showsRelatedParties(kin)
            ? [{ href: `${base}/related-parties`, label: 'Next of kin and nominees' }]
            : []),
          { href: `${base}/documents`, label: 'Documents' },
          { href: `${base}/consents`, label: 'Consent' },
          ...(individual ? [{ href: `${base}/signs-for`, label: 'Signs for' }] : []),
        ]}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
