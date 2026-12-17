import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { canCreateFiscalYear } from '@/modules/accounting/fiscal/fiscal-rules';
import { FiscalYearForm } from '@/modules/accounting/fiscal/components/fiscal-year-form';

export const metadata: Metadata = { title: 'New fiscal year' };

/** Create a fiscal year and its periods (`fiscal_period.open`). The year opens its record on success. */
export default async function NewFiscalYearPage() {
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const header = (
    <PageHeader
      eyebrow="Accounting · Fiscal calendar"
      title="New fiscal year"
      description="Choose how the year is divided into periods. A year can be split into calendar months, week patterns or periods you set out, or left undivided for now."
    />
  );

  if (!canCreateFiscalYear(holder)) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  return (
    <>
      {header}
      <Paper>
        <FiscalYearForm
          contextOrganisationId={resolved?.context.organization.id}
          cancelHref="/accounting/fiscal"
        />
      </Paper>
    </>
  );
}
