import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { load } from '@/lib/api/load';
import { ExitFileForm, ResolutionForm } from '@/modules/members/exits/components/evidence-form';
import { EVIDENCE_ITEMS } from '@/modules/members/exits/exit-query';
import { EVIDENCE_LABELS, evidenceNeeds, mayAddEvidence } from '@/modules/members/exits/exit-rules';
import { getLatestExit } from '@/modules/members/exits/exit-service';
import { MemberFormPage } from '@/modules/members/record/components/member-form-page';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';

export const metadata: Metadata = { title: 'Evidence of an exit' };

/** What proves the member's open exit: one thing for each kind. */
export default async function ExitEvidencePage({
  params,
}: {
  params: Promise<{ memberId: string; item: string }>;
}) {
  const { memberId, item: named } = await params;
  const item = EVIDENCE_ITEMS.find((known) => known === named);
  if (!item) notFound();
  const { label } = EVIDENCE_LABELS[item];
  return (
    <MemberFormPage
      memberId={memberId}
      title={label}
      section={item === 'resolution' ? 'Resolution' : 'File'}
      blocked={(member, profile) =>
        mayAddEvidence({ status: 'REQUESTED' }, member, permissionHolder(profile)) ? null : (
          <ForbiddenState description="Your role doesn't let you record this, or another branch than the member's is selected." />
        )
      }
    >
      {async ({ contextOrganisationId }) => {
        const latest = await load(getLatestExit(memberId));
        if (!latest.ok) return <MemberReadProblem problem={latest.problem} />;
        const exit = latest.value?.status === 'REQUESTED' ? latest.value : null;
        const evidence = exit && evidenceNeeds(exit);
        if (!exit || evidence?.item !== item) {
          return (
            <ForbiddenState
              title="There is nothing to add this to"
              description="This member has no open exit that needs it."
            />
          );
        }
        const form = {
          memberId,
          exit: { id: exit.id, rowVersion: exit.rowVersion },
          contextOrganisationId,
        };
        return item === 'resolution' ? (
          <ResolutionForm {...form} reference={exit.resolutionReference} />
        ) : (
          <ExitFileForm
            {...form}
            documentType={item === 'death-record' ? 'DEATH_RECORD' : 'SIGNED_FORM'}
            replaces={evidence.held}
          />
        );
      }}
    </MemberFormPage>
  );
}
