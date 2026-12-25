import type { Metadata } from 'next';
import { getOrganisationCountry } from '@/lib/api/lookups';
import { EditDraftPage } from '@/modules/members/applications/components/edit-draft-page';
import { IdentityForm } from '@/modules/members/applications/components/identity-form';
import { identityDefaults } from '@/modules/members/applications/identity-schema';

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
      {async ({ member, identifiers, contextOrganisationId }) => (
        <IdentityForm
          key={identifiers.rowVersion}
          draft={{ memberId, rowVersion: identifiers.rowVersion }}
          memberType={member.memberType}
          defaults={identityDefaults(identifiers.identifiers)}
          country={await getOrganisationCountry()}
          contextOrganisationId={contextOrganisationId}
        />
      )}
    </EditDraftPage>
  );
}
