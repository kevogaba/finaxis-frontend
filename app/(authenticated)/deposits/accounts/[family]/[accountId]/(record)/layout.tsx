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
import { accountPath, statementPath } from '@/modules/deposits/accounts/deposit-account-rules';
import { getDepositAccount } from '@/modules/deposits/accounts/deposit-account-service';
import { DepositProblemPage } from '@/modules/deposits/components/deposit-problem';
import { viewsAccounts } from '@/modules/deposits/deposits-permissions';
import { familyInfo, familyOfSlug } from '@/modules/deposits/families';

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
  if (!viewsAccounts(permissionHolder(selected.profile), family)) {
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
      />
      <RecordTabs
        label="Account sections"
        tabs={[
          { href: accountPath(family, accountId), label: 'Overview' },
          { href: statementPath(family, accountId), label: 'Statement' },
        ]}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
