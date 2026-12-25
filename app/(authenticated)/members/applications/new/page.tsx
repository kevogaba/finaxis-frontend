import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { captureAccess } from '@/modules/members/applications/application-rules';
import { applicationChoices, startTypes } from '@/modules/members/applications/application-choices';
import { StartApplicationForm } from '@/modules/members/applications/components/start-application-form';

export const metadata: Metadata = { title: 'Start application' };

export default async function StartApplicationPage() {
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;

  const header = (
    <PageHeader
      eyebrow="Members · Applications"
      title="Start application"
      description="Who it is for. You fill in the rest on their record, over as many visits as you need."
    />
  );
  const access = captureAccess(permissionHolder(selected.profile));
  if (access !== 'open') {
    return (
      <>
        {header}
        <Paper>
          {access === 'select-branch' ? (
            <ForbiddenState
              title="Choose your branch first"
              description="You start applications at your own branch. Choose it beside the institution's name at the top, then start again."
            />
          ) : (
            <ForbiddenState description="Your role doesn't let you start applications." />
          )}
        </Paper>
      </>
    );
  }

  const [memberTypes, { branches, branchesNote, languages, defaultLanguage }] = await Promise.all([
    startTypes(selected.profile),
    applicationChoices(selected.profile),
  ]);
  return (
    <>
      {header}
      {branches.length === 0 ? (
        <Paper>
          <ForbiddenState
            title="No branch to join"
            description="An application needs a home branch, and none can be shown to you. Ask your administrator for permission to view branches (branch.view)."
          />
        </Paper>
      ) : (
        <SectionCard title="Applicant">
          <StartApplicationForm
            memberTypes={memberTypes}
            branches={branches}
            branchesNote={branchesNote}
            languages={languages}
            defaultLanguage={defaultLanguage}
            contextOrganisationId={selected.context.organization.id}
          />
        </SectionCard>
      )}
    </>
  );
}
