import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import type { PermissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { accountToChange } from '../accounts/account-to-change';
import type { DepositAccount } from '../accounts/deposit-account-contract';
import { familyOfSlug } from '../families';
import { isTerm } from '../products/deposit-product-rules';
import type { DepositTerm } from './term-contract';
import { termMode, type TermMode } from './term-rules';
import { getRunningTerm } from './term-service';

type TermPage =
  | { ok: false; page: ReactNode }
  | {
      ok: true;
      account: DepositAccount;
      /** The one that runs; `null` only when the money can be placed. */
      term: DepositTerm | null;
      mode: TermMode;
      holder: PermissionHolder;
      contextOrganisationId: string;
      page: (body: ReactNode, title?: string) => ReactNode;
    };

/** What every form of a fixed or call deposit needs, or what the page says instead. */
export async function termPage(
  params: Promise<{ family: string; accountId: string }>,
  title: string,
  /** Whether the page places money, or is about money that is placed. */
  places: boolean,
): Promise<TermPage> {
  const { family, accountId } = await params;
  if (familyOfSlug(family) !== 'savings') notFound();
  const change = await accountToChange('savings', accountId, title);
  if (!change.ok) return change;
  const { account } = change.read;
  if (!isTerm(account.productType)) notFound();
  const page = (body: ReactNode, heading = title) => (
    <>
      <PageHeader
        eyebrow="Deposits and savings · Account"
        title={heading}
        description={`${account.accountNumber} · ${account.productName}`}
      />
      {body}
    </>
  );
  const instead = (body: ReactNode) => ({ ok: false as const, page: page(body) });
  const running = account.savings?.termRunning ? await load(getRunningTerm(accountId)) : null;
  if (running?.ok === false) return instead(<ErrorState problem={running.problem} />);
  const term = running?.value ?? null;
  const mode = termMode(account, term);
  if (mode === null || places !== (mode === 'place')) {
    const [heading, description] = account.savings?.termRunning
      ? ['The money is already placed', 'It can be placed again once this deposit ends.']
      : account.status === 'OPEN'
        ? ['Nothing is placed now', 'Place the money of this account first.']
        : ['The account isn’t open', 'A frozen or dormant account has to be put right first.'];
    return instead(
      <Paper>
        <EmptyState title={heading} description={description} />
      </Paper>,
    );
  }
  const { holder, contextOrganisationId } = change;
  return { ok: true, account, term, mode, holder, contextOrganisationId, page };
}
