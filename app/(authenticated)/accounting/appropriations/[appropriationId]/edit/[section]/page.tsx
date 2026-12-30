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
  APPROPRIATION_SECTIONS,
  isAppropriationSection,
} from '@/modules/accounting/appropriations/appropriation-sections';
import {
  getAppropriation,
  isAppropriationNotFound,
} from '@/modules/accounting/appropriations/appropriation-service';
import { AppropriationForm } from '@/modules/accounting/appropriations/components/appropriation-form';

interface EditAppropriationPageProps {
  params: Promise<{ appropriationId: string; section: string }>;
}

export async function generateMetadata({ params }: EditAppropriationPageProps): Promise<Metadata> {
  const { section } = await params;
  return {
    title: isAppropriationSection(section)
      ? APPROPRIATION_SECTIONS[section].edit
      : 'Edit appropriation',
  };
}

/** Change one part of a draft. Only its maker can, and only while it is a draft. */
export default async function EditAppropriationPage({ params }: EditAppropriationPageProps) {
  const { appropriationId, section } = await params;
  if (!UUID_PATTERN.test(appropriationId) || !isAppropriationSection(section)) notFound();
  const page = (content: ReactNode, note?: ReactNode) => (
    <>
      <PageHeader
        eyebrow={`${accountingWorkspace.name} · Surplus appropriation`}
        title={APPROPRIATION_SECTIONS[section].edit}
        description="Change the draft, then submit it for approval."
      />
      <PageStack>
        {note}
        <Paper>{content}</Paper>
      </PageStack>
    </>
  );
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  if (!resolved || !canPrepareAppropriations(holder)) return page(<ForbiddenState />);

  const read = await load(getAppropriation(appropriationId));
  if (!read.ok) {
    if (isAppropriationNotFound(read.problem.code)) notFound();
    return page(<ErrorState problem={read.problem} />);
  }
  const appropriation = read.value;
  const next = appropriationNextSteps(holder, appropriation, resolved.profile.user_id);
  if (!next.actions.includes('edit')) {
    return page(
      <ForbiddenState
        title="This appropriation can't be changed"
        description={appropriation.status === 'DRAFT' ? next.note : 'Only a draft can be changed.'}
      />,
    );
  }
  const initial = formValuesOf(appropriation);
  const options = await transferAccountOptions(
    holder,
    [
      ...initial.transfers.map((transfer) => transfer.accountId),
      ...[initial.dividendAccountId, initial.depositInterestAccountId].filter(Boolean),
    ],
    appropriation.functionalCurrencyCode,
  );
  if (!options.ok) return page(<ErrorState problem={options.problem} />);
  return page(
    <AppropriationForm
      {...options.value}
      draft={{ id: appropriation.id, rowVersion: appropriation.rowVersion, section }}
      initial={initial}
      limits={appropriation.limits}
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
