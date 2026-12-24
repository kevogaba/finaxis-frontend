import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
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
import { registerHref } from '@/modules/members/record/member-record-rules';
import { getMember } from '@/modules/members/record/member-record-service';
import { memberTypeLabel } from '@/modules/members/register/member-rules';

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
  const [member, branches] = await Promise.all([load(getMember(memberId)), getBranchIndex()]);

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
  const base = `/members/${memberId}`;
  return (
    <>
      <RecordHero
        back={{ href: registerHref(record.status), label: 'Back to the register' }}
        avatar={{ kind: 'person', name: record.displayName }}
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
      />
      <RecordTabs
        label="Member record sections"
        tabs={[
          { href: base, label: 'Overview' },
          { href: `${base}/addresses`, label: 'Addresses' },
          { href: `${base}/identity`, label: 'Identity and contacts' },
          { href: `${base}/related-parties`, label: 'Next of kin and nominees' },
        ]}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
