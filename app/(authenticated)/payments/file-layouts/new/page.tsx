import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { FileLayoutWizard } from '@/modules/payments/file-layouts/components/file-layout-wizard';
import { managesLayouts } from '@/modules/payments/file-layouts/file-layout-rules';

export const metadata: Metadata = { title: 'New file layout' };

export default async function NewFileLayoutPage() {
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  return (
    <>
      <PageHeader
        eyebrow="Payments · File layouts"
        title="New file layout"
        description="Say how a bank, a mobile money provider or an employer lays out a file."
      />
      {managesLayouts(permissionHolder(selected.profile)) ? (
        <FileLayoutWizard contextOrganisationId={selected.context.organization.id} />
      ) : (
        <Paper>
          <ForbiddenState description="Your role doesn't let you add file layouts." />
        </Paper>
      )}
    </>
  );
}
