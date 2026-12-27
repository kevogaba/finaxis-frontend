import type { Metadata } from 'next';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { isErased } from '@/modules/members/applications/application-rules';
import { RequestForm } from '@/modules/members/data-requests/components/request-form';
import { recordsDataRequests, REQUEST_KINDS } from '@/modules/members/data-requests/request-rules';
import { readResponseDays } from '@/modules/members/data-requests/request-service';
import { MemberFormPage } from '@/modules/members/record/components/member-form-page';

export const metadata: Metadata = { title: 'Record a data request' };

export default async function RecordDataRequestPage({
  params,
  searchParams,
}: {
  params: Promise<{ memberId: string }>;
  searchParams: Promise<{ kind?: string | string[] }>;
}) {
  const [{ memberId }, { kind }] = await Promise.all([params, searchParams]);
  return (
    <MemberFormPage
      memberId={memberId}
      title="Record a data request"
      section="Request"
      blocked={(member, profile) =>
        !recordsDataRequests(permissionHolder(profile)) ? (
          <ForbiddenState description="Your role doesn't let you record data requests." />
        ) : isErased(member) ? (
          <ForbiddenState
            title="Nothing more can be recorded"
            description="This person's details were erased on request."
          />
        ) : null
      }
    >
      {async ({ contextOrganisationId }) => (
        <RequestForm
          memberId={memberId}
          responseDays={await readResponseDays()}
          kind={REQUEST_KINDS.find((known) => known === kind) ?? ''}
          contextOrganisationId={contextOrganisationId}
        />
      )}
    </MemberFormPage>
  );
}
