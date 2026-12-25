import type { Metadata } from 'next';
import { load } from '@/lib/api/load';
import { getOrganisationCountry } from '@/lib/api/lookups';
import { EditDraftPage } from '@/modules/members/applications/components/edit-draft-page';
import { IdentityForm } from '@/modules/members/applications/components/identity-form';
import { identityDefaults } from '@/modules/members/applications/identity-schema';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';
import { getMemberIdentifiers } from '@/modules/members/record/member-record-service';

export const metadata: Metadata = { title: 'Edit identity and contacts' };

export default async function EditIdentityPage({
  params,
}: {
  params: Promise<{ memberId: string }>;
}) {
  const { memberId } = await params;
  return (
    <EditDraftPage
      memberId={memberId}
      title="Edit identity and contacts"
      description="A field left blank is not recorded."
      section="Identity and contacts"
    >
      {async ({ member, contextOrganisationId }) => {
        const [set, country] = await Promise.all([
          load(getMemberIdentifiers(memberId)),
          getOrganisationCountry(),
        ]);
        if (!set.ok) return <MemberReadProblem problem={set.problem} />;
        const { rowVersion, identifiers } = set.value;
        return (
          <IdentityForm
            key={rowVersion}
            draft={{ memberId, rowVersion }}
            memberType={member.memberType}
            defaults={identityDefaults(identifiers)}
            country={country}
            contextOrganisationId={contextOrganisationId}
          />
        );
      }}
    </EditDraftPage>
  );
}
