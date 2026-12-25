import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { countryOptions, withCurrent } from '@/lib/countries';
import { personalDefaults } from '@/modules/members/applications/application-schemas';
import { EditDraftPage } from '@/modules/members/applications/components/edit-draft-page';
import { PersonalDetailsForm } from '@/modules/members/applications/components/personal-details-form';
import { isIndividual } from '@/modules/members/register/member-rules';

/** Never the applicant's name: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Edit personal details' };

export default async function EditPersonalDetailsPage({
  params,
}: {
  params: Promise<{ memberId: string }>;
}) {
  const { memberId } = await params;
  return (
    <EditDraftPage
      memberId={memberId}
      title="Edit personal details"
      section="Personal details"
      proposable
    >
      {({ member, contextOrganisationId, proposes }) => {
        // Only a person has any.
        if (!isIndividual(member.memberType)) redirect(`/members/${memberId}`);
        return (
          <PersonalDetailsForm
            // A reload after a stale save starts the form again, on the version it brings.
            key={member.rowVersion}
            draft={{ memberId, rowVersion: member.rowVersion, proposes }}
            defaults={personalDefaults(member)}
            countries={withCurrent(countryOptions(), member.person?.nationality ?? undefined)}
            contextOrganisationId={contextOrganisationId}
          />
        );
      }}
    </EditDraftPage>
  );
}
