import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { holdsAccountingCode } from '@/modules/accounting/accounting-permissions';
import {
  accountStatusAllows,
  accountNextSteps,
  isAccountNotFound,
} from '@/modules/accounting/chart/chart-rules';
import { getGlAccount } from '@/modules/accounting/chart/chart-service';
import { AccountForm } from '@/modules/accounting/chart/components/account-form';

export const metadata: Metadata = { title: 'Edit account' };

interface EditAccountPageProps {
  params: Promise<{ accountId: string }>;
}

/** Edit a draft as a page of its own. Only the draft's author may save it (the platform checks). */
export default async function EditAccountPage({ params }: EditAccountPageProps) {
  const { accountId } = await params;
  if (!UUID_PATTERN.test(accountId)) notFound();

  const [account, selected] = await Promise.all([
    load(getGlAccount(accountId)),
    getCurrentContextProfile(),
  ]);
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const header = (
    <PageHeader
      eyebrow="Accounting · Chart of accounts"
      title="Edit account"
      description="Change the account's details. Its class and contra flag are fixed."
    />
  );

  if (!holdsAccountingCode(holder, 'gl_account.view')) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }
  if (!account.ok) {
    if (isAccountNotFound(account.problem.code)) notFound();
    return (
      <>
        {header}
        <Paper>
          <ErrorState problem={account.problem} />
        </Paper>
      </>
    );
  }

  const next = accountNextSteps(holder, account.value, resolved?.profile.user_id ?? '');
  if (!next.actions.includes('edit')) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState
            title="This account can't be edited"
            description={
              accountStatusAllows(account.value, 'edit')
                ? (next.note ?? "Your role doesn't allow this.")
                : 'Only a draft or an active account can be edited.'
            }
          />
        </Paper>
      </>
    );
  }

  return (
    <>
      {header}
      <Paper>
        <AccountForm
          account={account.value}
          contextOrganisationId={resolved?.context.organization.id}
          cancelHref={`/accounting/accounts/${accountId}`}
        />
      </Paper>
    </>
  );
}
