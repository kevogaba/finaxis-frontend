import type { Metadata } from 'next';
import { getBranchIndex } from '@/lib/api/lookups';
import { shortId } from '@/lib/format';
import { applicationChoices } from '@/modules/members/applications/application-choices';
import {
  entityDefaults,
  personalDefaults,
} from '@/modules/members/applications/application-schemas';
import { EditDraftPage } from '@/modules/members/applications/components/edit-draft-page';
import {
  EntityNameForm,
  NameAndMembershipForm,
} from '@/modules/members/applications/components/personal-details-form';
import { isIndividual } from '@/modules/members/register/member-rules';

/** Never the applicant's name: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Edit name and membership' };

export default async function EditNameAndMembershipPage({
  params,
}: {
  params: Promise<{ memberId: string }>;
}) {
  const { memberId } = await params;
  return (
    <EditDraftPage
      memberId={memberId}
      title="Edit name and membership"
      section="Name and membership"
    >
      {async ({ member, profile, contextOrganisationId }) => {
        const [{ branches, branchesNote, languages }, index] = await Promise.all([
          applicationChoices(profile, { language: member.preferredLanguage }),
          getBranchIndex(),
        ]);
        // The stored branch stays a choice even when it is closed or out of this person's list.
        const stored = {
          value: member.homeBranchId,
          label: index.get(member.homeBranchId)?.name ?? `Branch ${shortId(member.homeBranchId)}`,
        };
        const form = {
          draft: { memberId, rowVersion: member.rowVersion },
          branches: branches.some(({ value }) => value === stored.value)
            ? branches
            : [stored, ...branches],
          branchesNote,
          languages,
          contextOrganisationId,
        };
        // A reload after a stale save starts the form again, on the version it brings.
        return isIndividual(member.memberType) ? (
          <NameAndMembershipForm
            key={member.rowVersion}
            {...form}
            defaults={personalDefaults(member)}
          />
        ) : (
          <EntityNameForm
            key={member.rowVersion}
            {...form}
            memberType={member.memberType}
            defaults={entityDefaults(member)}
          />
        );
      }}
    </EditDraftPage>
  );
}
