import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { getCurrentContextProfile } from '@/auth/context-service';
import type { PermissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getBranchIndex } from '@/lib/api/lookups';
import { shortId } from '@/lib/format';
import { accountToChange } from '../accounts/account-to-change';
import type { DepositAccount } from '../accounts/deposit-account-contract';
import { familyOfSlug } from '../families';
import { SelectBranchFirst, WithdrawalRefused } from './components/withdrawal-refused';
import type { WithdrawalOutlook } from './withdrawal-contract';
import { takesFrom, type TakingCode } from './withdrawal-rules';
import { getWithdrawalOutlook } from './withdrawal-service';

interface SavingsPageOptions {
  params: Promise<{ family: string; accountId: string }>;
  title: string;
  /** The permission that lets the reader do it at the account's branch. */
  code: TakingCode;
  /** What the page says without it. */
  refusal: string;
  /** Which of the reasons against a withdrawal also stand against this. All of them if left out. */
  blockedBy?: (refusals: readonly string[]) => readonly string[];
}

type SavingsPage =
  | { ok: false; page: ReactNode }
  | {
      ok: true;
      account: DepositAccount;
      outlook: WithdrawalOutlook;
      holder: PermissionHolder;
      contextOrganisationId: string;
      /** The page's heading over its body. */
      page: (body: ReactNode) => ReactNode;
    };

/** What every form that takes money from a savings account needs, or what the page says instead: the
 * account, the permission at its branch, that branch selected, and nothing in the way. */
export async function savingsPage({
  params,
  title,
  code,
  refusal,
  blockedBy = (refusals) => refusals,
}: SavingsPageOptions): Promise<SavingsPage> {
  const { family, accountId } = await params;
  // Member deposits are paid back only when the member leaves.
  if (familyOfSlug(family) !== 'savings') notFound();
  const change = await accountToChange('savings', accountId, title, {
    at: (holder, _family, { branchId }) => takesFrom(holder, code, null, branchId) !== 'none',
    refusal,
  });
  if (!change.ok) return change;
  const { account } = change.read;
  const page = (body: ReactNode) => (
    <>
      <PageHeader
        eyebrow="Deposits and savings · Account"
        title={title}
        description={`${account.accountNumber} · ${account.productName}`}
      />
      {body}
    </>
  );
  const instead = (body: ReactNode) => ({ ok: false as const, page: page(body) });
  const selected = await getCurrentContextProfile(); // cached: accountToChange read it
  const branchId = selected.kind === 'resolved' ? (selected.context.branch?.id ?? null) : null;
  if (takesFrom(change.holder, code, branchId, account.branchId) === 'select-branch') {
    const branch = (await getBranchIndex()).get(account.branchId)?.name;
    return instead(<SelectBranchFirst branch={branch ?? `Branch ${shortId(account.branchId)}`} />);
  }
  const read = await load(getWithdrawalOutlook(accountId));
  if (!read.ok) return instead(<ErrorState problem={read.problem} />);
  const blocked = blockedBy(read.value.refusals);
  if (blocked.length > 0) return instead(<WithdrawalRefused refusals={blocked} />);
  return {
    ok: true,
    account,
    outlook: read.value,
    holder: change.holder,
    contextOrganisationId: change.contextOrganisationId,
    page,
  };
}
