import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { UUID_PATTERN } from '@/lib/api/wire';
import { canCreateAccount } from '@/modules/accounting/chart/chart-rules';
import { AccountForm } from '@/modules/accounting/chart/components/account-form';

export const metadata: Metadata = { title: 'Create account' };

interface NewAccountPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Create a draft account. A new account starts as a draft; a different person approves it.
 * `?parent=<account id>` prefills the parent (the record's Add child account link). */
export default async function NewAccountPage({ searchParams }: NewAccountPageProps) {
  const { parent } = await searchParams;
  const parentAccountId =
    typeof parent === 'string' && UUID_PATTERN.test(parent) ? parent : undefined;
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const header = (
    <PageHeader
      eyebrow="Accounting · Chart of accounts"
      title="New account"
      description="A new account starts as a draft. After you submit it, a different person must approve it."
    />
  );

  if (!canCreateAccount(holder)) {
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
        <AccountForm
          contextOrganisationId={resolved?.context.organization.id}
          cancelHref="/accounting/accounts"
          initialParentAccountId={parentAccountId}
        />
      </Paper>
    </>
  );
}
