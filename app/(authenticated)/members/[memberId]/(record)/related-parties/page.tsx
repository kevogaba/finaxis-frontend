import Alert from '@mui/material/Alert';
import Paper from '@mui/material/Paper';
import { PageStack } from '@/components/data-display/page-stack';
import { load } from '@/lib/api/load';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';
import { RelatedPartiesSections } from '@/modules/members/record/components/related-parties-section';
import { getMember, getMemberRelatedParties } from '@/modules/members/record/member-record-service';

interface MemberRelatedPartiesPageProps {
  params: Promise<{ memberId: string }>;
}

export default async function MemberRelatedPartiesPage({ params }: MemberRelatedPartiesPageProps) {
  const { memberId } = await params;
  const [member, set] = await Promise.all([
    load(getMember(memberId)), // cached: the layout's read
    load(getMemberRelatedParties(memberId)),
  ]);
  if (!member.ok) return null; // the layout renders the failure
  if (!set.ok) {
    return (
      <Paper>
        <MemberReadProblem problem={set.problem} />
      </Paper>
    );
  }
  const { masked, parties } = set.value;
  return (
    <PageStack>
      {masked && parties.length > 0 && (
        <Alert severity="info" role="note">
          Only part of each contact and identification number is shown.
        </Alert>
      )}
      <RelatedPartiesSections parties={parties} />
    </PageStack>
  );
}
