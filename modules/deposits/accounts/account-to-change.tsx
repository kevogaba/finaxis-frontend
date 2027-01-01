import type { ReactNode } from 'react';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder, type PermissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { uuidSchema } from '@/lib/api/wire';
import { RecordProblemPage } from '@/components/data-display/record-problem';
import type { DepositFamily } from '../families';
import { viewsAccounts } from '../deposits-permissions';
import type { DepositAccount, DepositAccountRecord } from './deposit-account-contract';
import { changesAccount } from './deposit-account-rules';
import { getDepositAccount } from './deposit-account-service';

type AccountToChange =
  | { ok: false; page: ReactNode }
  | {
      ok: true;
      read: DepositAccountRecord;
      holder: PermissionHolder;
      contextOrganisationId: string;
    };

/** The account a form changes, or what the page says instead of the form. */
export async function accountToChange(
  family: DepositFamily,
  accountId: string,
  title: string,
  /** What lets the reader do it, when that is not keeping accounts. */
  allows: {
    at: (holder: PermissionHolder, family: DepositFamily, account: DepositAccount) => boolean;
    refusal: string;
  } = {
    at: changesAccount,
    refusal: "Your role doesn't let you change accounts of this branch.",
  },
): Promise<AccountToChange> {
  const problem = (page: ReactNode) => ({ ok: false as const, page });
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return problem(null);
  const holder = permissionHolder(selected.profile);
  const eyebrow = 'Deposits and savings · Account';
  if (!uuidSchema.safeParse(accountId).success || !viewsAccounts(holder, family)) {
    return problem(<RecordProblemPage eyebrow={eyebrow} title={title} problem={null} />);
  }
  const read = await load(getDepositAccount(family, accountId));
  if (!read.ok) {
    return problem(<RecordProblemPage eyebrow={eyebrow} title={title} problem={read.problem} />);
  }
  const { account } = read.value;
  if (account.status === 'CLOSED') {
    return problem(
      <>
        <PageHeader eyebrow={eyebrow} title={title} description={account.accountNumber} />
        <Paper>
          <EmptyState title="This account is closed" description="Nothing can change on it." />
        </Paper>
      </>,
    );
  }
  if (!allows.at(holder, family, account)) {
    return problem(
      <RecordProblemPage
        eyebrow={eyebrow}
        title={title}
        problem={null}
        description={allows.refusal}
      />,
    );
  }
  return {
    ok: true,
    read: read.value,
    holder,
    contextOrganisationId: selected.context.organization.id,
  };
}
