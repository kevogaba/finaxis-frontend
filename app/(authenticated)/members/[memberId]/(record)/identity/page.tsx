import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { SectionCard } from '@/components/data-display/section-card';
import { load } from '@/lib/api/load';
import { canVerify } from '@/modules/members/applications/acts';
import { needsCheck } from '@/modules/members/verification/verification-rules';
import { IdentifiersTable } from '@/modules/members/record/components/identifiers-table';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';
import { getMember, getMemberIdentifiers } from '@/modules/members/record/member-record-service';

interface MemberIdentityPageProps {
  params: Promise<{ memberId: string }>;
}

export default async function MemberIdentityPage({ params }: MemberIdentityPageProps) {
  const { memberId } = await params;
  const [member, set, selected] = await Promise.all([
    load(getMember(memberId)), // cached: the layout's read
    load(getMemberIdentifiers(memberId)),
    getCurrentContextProfile(),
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
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const checks = canVerify(member.value, profile?.user_id, permissionHolder(profile));
  const failed = checks && identifiers.some(({ verificationStatus: found }) => found === 'FAILED');
  const description = [
    masked && identifiers.length > 0 ? 'Only part of each value is shown.' : null,
    checks && identifiers.some(needsCheck)
      ? 'Check each number against its document, then complete the checks.'
      : null,
    failed
      ? 'An application with a number that isn’t verified can’t go on: somebody who decides on applications can send it back to be corrected.'
      : null,
  ].filter(Boolean);
  return (
    <SectionCard
      title="Identity and contacts"
      description={description.length > 0 ? description.join(' ') : undefined}
    >
      {identifiers.length === 0 ? (
        <EmptyState title="No identity number or contact recorded" />
      ) : (
        <IdentifiersTable
          identifiers={identifiers}
          // A draft was never checked, unless it was sent back: History says so.
          checksUnder={member.value.submittedAt ? `/members/${memberId}/identity` : undefined}
          check={
            checks
              ? {
                  memberId,
                  rowVersion: member.value.rowVersion,
                  contextOrganisationId:
                    selected.kind === 'resolved' ? selected.context.organization.id : undefined,
                }
              : undefined
          }
        />
      )}
    </SectionCard>
  );
}
