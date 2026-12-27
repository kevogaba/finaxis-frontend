import type { Metadata } from 'next';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { getOrganisationCountry } from '@/lib/api/lookups';
import { MemberFormPage } from '@/modules/members/record/components/member-form-page';
import { PayoutAccountForm } from '@/modules/payments/payout-accounts/components/payout-account-form';
import { proposesPayoutAccount } from '@/modules/payments/payout-accounts/payout-account-rules';

const TITLE = 'Add a payout account';
export const metadata: Metadata = { title: TITLE };

/** Where a member is to be paid. A second person approves it before any money goes there. */
export default async function NewPayoutAccountPage({
  params,
}: {
  params: Promise<{ memberId: string }>;
}) {
  const { memberId } = await params;
  return (
    <MemberFormPage
      memberId={memberId}
      title={TITLE}
      section="Where the member is paid"
      blocked={(member, profile) =>
        proposesPayoutAccount(member, permissionHolder(profile)) ? null : (
          <ForbiddenState
            title="No account can be added here"
            description="An account is added for a member who was admitted and hasn't left, by a person who may propose one at the member's branch."
          />
        )
      }
    >
      {async ({ contextOrganisationId }) => (
        <PayoutAccountForm
          memberId={memberId}
          country={await getOrganisationCountry()}
          contextOrganisationId={contextOrganisationId}
        />
      )}
    </MemberFormPage>
  );
}
