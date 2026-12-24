import Paper from '@mui/material/Paper';
import { EmptyState } from '@/components/data-display/empty-state';
import { SectionCard } from '@/components/data-display/section-card';
import { load } from '@/lib/api/load';
import { IdentifiersTable } from '@/modules/members/record/components/identifiers-table';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';
import { getMember, getMemberIdentifiers } from '@/modules/members/record/member-record-service';

interface MemberIdentityPageProps {
  params: Promise<{ memberId: string }>;
}

export default async function MemberIdentityPage({ params }: MemberIdentityPageProps) {
  const { memberId } = await params;
  const [member, set] = await Promise.all([
    load(getMember(memberId)), // cached: the layout's read
    load(getMemberIdentifiers(memberId)),
  ]);
  if (!member.ok) return null; // the layout renders the failure
  if (!set.ok) {
    return (
      <Paper>
        <MemberReadProblem problem={set.problem} />
      </Paper>
    );
  }

  const { identifiers, masked } = set.value;
  return (
    <SectionCard
      title="Identity and contacts"
      description={
        masked && identifiers.length > 0 ? 'Only part of each value is shown.' : undefined
      }
    >
      {identifiers.length === 0 ? (
        <EmptyState title="No identity number or contact recorded" />
      ) : (
        <IdentifiersTable identifiers={identifiers} />
      )}
    </SectionCard>
  );
}
