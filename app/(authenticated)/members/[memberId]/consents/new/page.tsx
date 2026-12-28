import type { Metadata } from 'next';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { load } from '@/lib/api/load';
import { ConsentForm } from '@/modules/members/consent/components/consent-form';
import { consentBlock, type ConsentBlock } from '@/modules/members/consent/consent-access';
import { consentStanding } from '@/modules/members/consent/consent-rules';
import { getMemberConsents } from '@/modules/members/consent/consent-service';
import { MemberFormPage } from '@/modules/members/record/components/member-form-page';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';

export const metadata: Metadata = { title: 'Record an answer' };

const BLOCKED: Record<ConsentBlock, { title?: string; description: string }> = {
  'no-access': { description: "Your role doesn't let you record what this member agrees to." },
  erased: {
    title: 'Nothing more can be recorded',
    description: "This person's details were erased on request.",
  },
  'select-branch': {
    title: 'Choose your branch first',
    description:
      "Choose this member's branch beside the institution's name at the top, then open this page again.",
  },
};

export default async function RecordConsentPage({
  params,
}: {
  params: Promise<{ memberId: string }>;
}) {
  const { memberId } = await params;
  return (
    <MemberFormPage
      memberId={memberId}
      title="Record an answer"
      section="Consent"
      blocked={(member, profile) => {
        const block = consentBlock(member, permissionHolder(profile));
        return block && <ForbiddenState {...BLOCKED[block]} />;
      }}
    >
      {async ({ contextOrganisationId }) => {
        const read = await load(getMemberConsents(memberId, { page: 0, size: 10 }));
        return read.ok ? (
          <ConsentForm
            memberId={memberId}
            wordings={read.value.wordings}
            standing={consentStanding(read.value.current)}
            contextOrganisationId={contextOrganisationId}
          />
        ) : (
          <MemberReadProblem problem={read.problem} />
        );
      }}
    </MemberFormPage>
  );
}
