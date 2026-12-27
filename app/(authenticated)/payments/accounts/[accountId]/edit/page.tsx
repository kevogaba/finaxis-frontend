import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { AccountSettingsForm } from '@/modules/payments/accounts/components/account-settings-form';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { proposesAccounts } from '@/modules/payments/accounts/settlement-account-rules';
import {
  getAccount,
  settingsLayoutChoices,
} from '@/modules/payments/accounts/settlement-account-service';

export const metadata: Metadata = { title: 'Edit account settings' };

const TITLE = 'Edit account settings';

interface EditAccountPageProps {
  params: Promise<{ accountId: string }>;
}

export default async function EditAccountPage({ params }: EditAccountPageProps) {
  const { accountId } = await params;
  if (!UUID_PATTERN.test(accountId)) notFound();
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  if (!proposesAccounts(permissionHolder(selected.profile))) {
    return (
      <PaymentsProblem
        section="Bank accounts and floats"
        title={TITLE}
        problem={null}
        description="Your role doesn't let you change accounts."
      />
    );
  }
  const account = await load(getAccount(accountId));
  if (!account.ok) {
    if (account.problem.code === 'resource_not_found') notFound();
    return (
      <PaymentsProblem section="Bank accounts and floats" title={TITLE} problem={account.problem} />
    );
  }
  const layouts = await settingsLayoutChoices(account.value);
  return (
    <>
      <PageHeader
        eyebrow={`Payments · ${account.value.name}`}
        title={TITLE}
        description="These change at once. Its kind, branch, number and mapping set never change: for those, close this account and add another."
      />
      {account.value.status === 'APPROVED' ? (
        <SectionCard title="Settings">
          <AccountSettingsForm
            account={account.value}
            layouts={layouts}
            contextOrganisationId={selected.context.organization.id}
          />
        </SectionCard>
      ) : (
        <Paper>
          <EmptyState
            title="This account isn't in use"
            description="Only an account that was approved, and isn't closed, can be changed."
          />
        </Paper>
      )}
    </>
  );
}
