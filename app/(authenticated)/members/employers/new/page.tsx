import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { RegisterEmployerForm } from '@/modules/members/employers/components/employer-form';
import { managesEmployers } from '@/modules/members/employers/employer-rules';

export const metadata: Metadata = { title: 'Register employer' };

export default async function RegisterEmployerPage() {
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  return (
    <>
      <PageHeader
        eyebrow="Members · Employers"
        title="Register employer"
        description="Someone else approves it before members can be linked to it."
      />
      {managesEmployers(permissionHolder(selected.profile)) ? (
        <SectionCard title="Employer">
          <RegisterEmployerForm contextOrganisationId={selected.context.organization.id} />
        </SectionCard>
      ) : (
        <Paper>
          <ForbiddenState description="Your role doesn't let you register employers." />
        </Paper>
      )}
    </>
  );
}
