import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import AccountBalanceWalletOutlined from '@mui/icons-material/AccountBalanceWalletOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { RecordHero } from '@/components/data-display/record-hero';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { StatusChip } from '@/components/data-display/status-chip';
import { TabContent } from '@/components/data-display/tab-content';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import { DepositAccountActions } from '@/modules/deposits/accounts/components/deposit-account-actions';
import {
  accountPath,
  changesAccount,
  monthlyPath,
  statementPath,
} from '@/modules/deposits/accounts/deposit-account-rules';
import { getDepositAccount } from '@/modules/deposits/accounts/deposit-account-service';
import { DepositProblemPage } from '@/modules/deposits/components/deposit-problem';
import { viewsAccounts } from '@/modules/deposits/deposits-permissions';
import { familyInfo, familyOfSlug } from '@/modules/deposits/families';
import {
  hasInstructions,
  instructionsPath,
} from '@/modules/deposits/instructions/instruction-rules';
import { askableKinds, holdsPath } from '@/modules/deposits/requests/deposit-request-rules';
import { waitingRequest } from '@/modules/deposits/requests/deposit-request-service';
import { isTerm } from '@/modules/deposits/products/deposit-product-rules';
import {
  endEarlyPath,
  endsOnNote,
  MODE_LABELS,
  placeTermPath,
  placeTitle,
  termEndPath,
  termMode,
  termsPath,
} from '@/modules/deposits/terms/term-rules';
import { getRunningTerm } from '@/modules/deposits/terms/term-service';
import { movePath, payOwedPath } from '@/modules/deposits/transfers/transfer-rules';
import {
  offersTaking,
  offersWithdrawal,
  takeOutPath,
  TRANSFER,
} from '@/modules/deposits/withdrawals/withdrawal-rules';

/** Never the member's name or number: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Deposit account' };

const EYEBROW = 'Deposits and savings · Accounts';

interface DepositAccountLayoutProps {
  children: ReactNode;
  params: Promise<{ family: string; accountId: string }>;
}

/** One account: what it is and its tabs. Each tab reads its own rows. */
export default async function DepositAccountLayout({
  children,
  params,
}: DepositAccountLayoutProps) {
  const { family: slug, accountId } = await params;
  const family = familyOfSlug(slug);
  if (family === null || !UUID_PATTERN.test(accountId)) notFound();
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!viewsAccounts(holder, family)) {
    return <DepositProblemPage eyebrow={EYEBROW} title="Account" problem={null} />;
  }
  const read = await load(getDepositAccount(family, accountId));
  if (!read.ok) {
    return (
      <DepositProblemPage
        eyebrow={EYEBROW}
        title="Account"
        problem={read.problem}
        description="You don't have access to this account."
      />
    );
  }
  const { account } = read.value;
  const branches = await resolveBranchNames([account.branchId], selected.profile);
  const changes = changesAccount(holder, family, account);
  const takesOut = offersWithdrawal(holder, account);
  const moves = offersTaking(holder, TRANSFER, account);
  const waiting = changes ? await waitingRequest(family, accountId) : null;
  // Only one request can wait, so nothing is offered beside one.
  const asks = !changes || (waiting?.ok && waiting.value.request) ? [] : askableKinds(account);
  const running = account.savings?.termRunning ? await load(getRunningTerm(accountId)) : null;
  const term = running?.ok ? running.value : null;
  const mode = changes ? termMode(account, term) : null;
  const { name, accountsPath } = familyInfo(family);
  return (
    <>
      <RecordHero
        back={{ href: accountsPath, label: 'Back to accounts' }}
        avatar={{ kind: 'icon', icon: <AccountBalanceWalletOutlined /> }}
        eyebrow={`${name} · Account`}
        title={account.accountNumber}
        subtitle={[
          account.savings?.name,
          account.productName,
          branches.get(account.branchId) ?? `Branch ${shortId(account.branchId)}`,
        ]
          .filter(Boolean)
          .join(' · ')}
        status={<StatusChip value={account.status} />}
        actions={
          (changes || takesOut || moves) && (
            <DepositAccountActions
              account={account}
              family={family}
              changes={changes}
              asks={asks}
              takeOutHref={takesOut ? takeOutPath(accountId) : null}
              moving={moves ? { move: movePath(accountId), payOwed: payOwedPath(accountId) } : null}
              term={
                mode && {
                  next:
                    mode === 'place'
                      ? {
                          label: placeTitle(account.productType),
                          href: placeTermPath(accountId),
                          places: true,
                        }
                      : { label: MODE_LABELS[mode], href: termEndPath(accountId), places: false },
                  endEarlyHref:
                    mode !== 'place' && asks.length > 0 ? endEarlyPath(accountId) : null,
                }
              }
              contextOrganisationId={selected.context.organization.id}
            />
          )
        }
        note={term?.endsOn ? endsOnNote(term.endsOn) : undefined}
      />
      <RecordTabs
        label="Account sections"
        tabs={[
          { href: accountPath(family, accountId), label: 'Overview' },
          { href: statementPath(family, accountId), label: 'Statement' },
          { href: holdsPath(family, accountId), label: 'Pledges and holds' },
          ...(isTerm(account.productType) ? [{ href: termsPath(accountId), label: 'Terms' }] : []),
          ...(hasInstructions(account)
            ? [{ href: instructionsPath(accountId), label: 'Standing instructions' }]
            : []),
          ...(family === 'bosa' ? [{ href: monthlyPath(accountId), label: 'Monthly amount' }] : []),
        ]}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
