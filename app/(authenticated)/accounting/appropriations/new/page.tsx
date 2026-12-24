import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { transferAccountOptions } from '@/modules/accounting/appropriations/appropriation-options';
import { canPrepareAppropriations } from '@/modules/accounting/appropriations/appropriation-rules';
import { AppropriationForm } from '@/modules/accounting/appropriations/components/appropriation-form';

export const metadata: Metadata = { title: 'New appropriation' };

/** Create a draft appropriation. Nothing posts until someone else approves it. */
export default async function NewAppropriationPage() {
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const allowed = resolved !== null && canPrepareAppropriations(holder);
  const options = allowed ? await transferAccountOptions(holder, []) : null;

  return (
    <>
      <PageHeader
        eyebrow={`${accountingWorkspace.name} · Surplus appropriation`}
        title="New appropriation"
        description="This creates a draft. After you submit it, someone else approves it, and only then does it post."
      />
      <Paper>
        {options === null && <ForbiddenState />}
        {options?.ok === false && <ErrorState problem={options.problem} />}
        {options?.ok && (
          <AppropriationForm
            {...options.value}
            cancelHref="/accounting/appropriations"
            contextOrganisationId={resolved?.context.organization.id}
          />
        )}
      </Paper>
    </>
  );
}
