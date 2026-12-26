import type { Metadata } from 'next';
import Alert from '@mui/material/Alert';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { captureAccess } from '@/modules/members/applications/application-rules';
import {
  applicationChoices,
  getCaptureOptions,
} from '@/modules/members/applications/application-choices';
import { StartApplicationForm } from '@/modules/members/applications/components/start-application-form';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';
import { memberTypeLabel } from '@/modules/members/register/member-rules';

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

  const [options, { branches, branchesNote, languages }] = await Promise.all([
    load(getCaptureOptions()),
    applicationChoices(selected.profile),
  ]);
  if (!options.ok) {
    return (
      <>
        {header}
        <Paper>
          <MemberReadProblem problem={options.problem} />
        </Paper>
      </>
    );
  }
  const { memberTypes, defaultLanguage, blockedBy } = options.value;
  const noBylaws = blockedBy.includes('member.bylaw_version_missing');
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
      ) : memberTypes.length === 0 ? (
        <Paper>
          <ForbiddenState
            title="Nobody can apply yet"
            description="The by-laws in force don't say who can be a member. Ask your administrator to complete them."
          />
        </Paper>
      ) : (
        <PageStack>
          {noBylaws && (
            <Alert severity="info" role="note">
              No by-laws are in force, so only an individual can apply for now.
            </Alert>
          )}
          <SectionCard title="Applicant">
            <StartApplicationForm
              memberTypes={memberTypes.map((type) => ({
                value: type,
                label: memberTypeLabel(type),
              }))}
              branches={branches}
              branchesNote={branchesNote}
              languages={languages}
              defaultLanguage={defaultLanguage}
              contextOrganisationId={selected.context.organization.id}
            />
          </SectionCard>
        </PageStack>
      )}
    </>
  );
}
