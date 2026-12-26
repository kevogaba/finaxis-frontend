import type { Metadata } from 'next';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { load } from '@/lib/api/load';
import { ExitForm } from '@/modules/members/exits/components/exit-form';
import { exitKindOptions, recordsExits } from '@/modules/members/exits/exit-rules';
import { MemberFormPage } from '@/modules/members/record/components/member-form-page';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';
import { getLatestStatusRequest } from '@/modules/members/status/status-service';

export const metadata: Metadata = { title: 'Record an exit' };

export default async function RecordExitPage({
  params,
}: {
  params: Promise<{ memberId: string }>;
}) {
  const { memberId } = await params;
  return (
    <MemberFormPage
      memberId={memberId}
      title="Record an exit"
      section="Exit"
      blocked={(member, profile) =>
        recordsExits(member, false, permissionHolder(profile)) ? null : (
          <ForbiddenState
            title="An exit can't be recorded here"
            description="It is recorded for an active, dormant or suspended member, at their branch, by somebody whose role lets them change a member's status."
          />
        )
      }
    >
      {async ({ member, contextOrganisationId }) => {
        const waiting = await load(getLatestStatusRequest(memberId));
        if (!waiting.ok) return <MemberReadProblem problem={waiting.problem} />;
        if (waiting.value?.status === 'PENDING') {
          return (
            <ForbiddenState
              title="A status change comes first"
              description="A status change of this member is waiting for a decision. See it under Status changes."
            />
          );
        }
        return (
          <ExitForm
            member={{ memberId, rowVersion: member.rowVersion }}
            kinds={exitKindOptions(member.memberType)}
            contextOrganisationId={contextOrganisationId}
          />
        );
      }}
    </MemberFormPage>
  );
}
