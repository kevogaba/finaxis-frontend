import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAnywhere, permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { ChangeEmployerForm } from '@/modules/members/employers/components/employer-form';
import { EmployerProblem } from '@/modules/members/employers/components/employer-problem';
import {
  employerActions,
  EMPLOYERS_PATH,
  managesEmployers,
  waitingProposal,
} from '@/modules/members/employers/employer-rules';
import { getEmployer } from '@/modules/members/employers/employer-service';
import { EMPLOYER_VIEW } from '@/modules/members/members-permissions';

export const metadata: Metadata = { title: 'Edit employer' };

export default async function EditEmployerPage({
  params,
}: {
  params: Promise<{ employerId: string }>;
}) {
  const { employerId } = await params;
  if (!UUID_PATTERN.test(employerId)) notFound();
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!canAnywhere(holder, EMPLOYER_VIEW)) {
    return <EmployerProblem title="Edit employer" problem={null} />;
  }
  const result = await load(getEmployer(employerId));
  if (!result.ok) {
    if (result.problem.code === 'resource_not_found') notFound();
    return <EmployerProblem title="Edit employer" problem={result.problem} />;
  }

  const employer = result.value;
  const open = employerActions(employer, selected.profile.user_id, holder).includes('edit');
  return (
    <>
      <PageHeader
        eyebrow="Members · Employers"
        title="Edit employer"
        description={`${employer.name} (${employer.code}). Someone else approves the change before it is used.`}
      />
      {open ? (
        <SectionCard title="Employer">
          <ChangeEmployerForm
            // A reload after a stale save starts the form again, on the version it brings.
            key={employer.rowVersion}
            employerId={employer.id}
            rowVersion={employer.rowVersion}
            defaults={{ name: employer.name, checkOffCode: employer.checkOffCode ?? '' }}
            contextOrganisationId={selected.context.organization.id}
          />
        </SectionCard>
      ) : (
        <Paper>
          <ForbiddenState
            title="This employer can't be edited now"
            description={
              !managesEmployers(holder)
                ? "Your role doesn't let you change employers."
                : waitingProposal(employer) === null
                  ? 'Its registration was rejected or withdrawn.'
                  : 'Something about it is waiting for approval. It has to be decided or withdrawn first.'
            }
            action={
              <NextLink href={`${EMPLOYERS_PATH}/${employer.id}`}>Back to the employer</NextLink>
            }
          />
        </Paper>
      )}
    </>
  );
}
