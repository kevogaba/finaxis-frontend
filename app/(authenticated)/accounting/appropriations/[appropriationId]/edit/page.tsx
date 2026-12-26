import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageStack } from '@/components/data-display/page-stack';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { formValuesOf } from '@/modules/accounting/appropriations/appropriation-form-schema';
import { transferAccountOptions } from '@/modules/accounting/appropriations/appropriation-options';
import {
  appropriationNextSteps,
  canPrepareAppropriations,
  isRejectedDraft,
} from '@/modules/accounting/appropriations/appropriation-rules';
import {
  getAppropriation,
  isAppropriationNotFound,
} from '@/modules/accounting/appropriations/appropriation-service';
import { AppropriationForm } from '@/modules/accounting/appropriations/components/appropriation-form';

export const metadata: Metadata = { title: 'Edit appropriation' };

interface EditAppropriationPageProps {
  params: Promise<{ appropriationId: string }>;
}

/** Change a draft. Only its maker can, and only while it is a draft. */
export default async function EditAppropriationPage({ params }: EditAppropriationPageProps) {
  const { appropriationId } = await params;
  if (!UUID_PATTERN.test(appropriationId)) notFound();
  const page = (content: ReactNode, note?: ReactNode) => (
    <>
      <PageHeader
        eyebrow={`${accountingWorkspace.name} · Surplus appropriation`}
        title="Edit appropriation"
        description="Change the draft, then submit it for approval."
      />
      <PageStack>
        {note}
        {content}
      </PageStack>
    </>
  );
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  if (!resolved || !canPrepareAppropriations(holder))
    return page(
      <Paper>
        <ForbiddenState />
      </Paper>,
    );

  const read = await load(getAppropriation(appropriationId));
  if (!read.ok) {
    if (isAppropriationNotFound(read.problem.code)) notFound();
    return page(
      <Paper>
        <ErrorState problem={read.problem} />
      </Paper>,
    );
  }
  const appropriation = read.value;
  const next = appropriationNextSteps(holder, appropriation, resolved.profile.user_id);
  if (!next.actions.includes('edit')) {
    return page(
      <Paper>
        <ForbiddenState
          title="This appropriation can't be changed"
          description={
            appropriation.status === 'DRAFT' ? next.note : 'Only a draft can be changed.'
          }
        />
      </Paper>,
    );
  }
  const initial = formValuesOf(appropriation);
  const options = await transferAccountOptions(
    holder,
    [...initial.transfers.map((transfer) => transfer.accountId), initial.dividendAccountId].filter(
      Boolean,
    ),
    appropriation.functionalCurrencyCode,
  );
  if (!options.ok)
    return page(
      <Paper>
        <ErrorState problem={options.problem} />
      </Paper>,
    );
  return page(
    <AppropriationForm
      {...options.value}
      draft={{ id: appropriation.id, rowVersion: appropriation.rowVersion }}
      initial={initial}
      cancelHref={`/accounting/appropriations/${appropriation.id}`}
      contextOrganisationId={resolved.context.organization.id}
    />,
    isRejectedDraft(appropriation) && (
      <Alert severity="warning" role="note">
        <AlertTitle>Rejected: changes needed</AlertTitle>
        {appropriation.statusReason ?? 'No reason was given.'}
      </Alert>
    ),
  );
}
