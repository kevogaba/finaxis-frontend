import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import AccountBalanceWalletOutlined from '@mui/icons-material/AccountBalanceWalletOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAnywhere, permissionHolder } from '@/auth/permissions';
import { RecordHero } from '@/components/data-display/record-hero';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { StatusChip } from '@/components/data-display/status-chip';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import { MEMBER_VIEW } from '@/modules/members/members-permissions';
import { ShareAccountActions } from '@/modules/shares/accounts/components/share-account-actions';
import { ShareAccountProblem } from '@/modules/shares/accounts/components/share-account-problem';
import {
  choosesPayoutRoute,
  paymentAt,
  sharePaymentPath,
} from '@/modules/shares/accounts/payment-rules';
import {
  SHARE_ACCOUNTS_PATH,
  shareAccountPath,
  shareStatementPath,
} from '@/modules/shares/accounts/share-account-rules';
import { getShareAccount } from '@/modules/shares/accounts/share-account-service';
import { asksTransfers, askTransferPath } from '@/modules/shares/requests/request-rules';

/** Never the member's name or number: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Share account' };

const EYEBROW = 'Shares · Share account';

interface ShareAccountLayoutProps {
  children: ReactNode;
  params: Promise<{ accountId: string }>;
}

/** One account: whose it is and its tabs. Each tab reads its own rows. */
export default async function ShareAccountLayout({ children, params }: ShareAccountLayoutProps) {
  const { accountId } = await params;
  if (!UUID_PATTERN.test(accountId)) notFound();
  const [read, selected] = await Promise.all([
    load(getShareAccount(accountId)),
    getCurrentContextProfile(),
  ]);
  if (!read.ok) {
    if (read.problem.code === 'resource_not_found') notFound();
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title="Share account" />
        <ShareAccountProblem problem={read.problem} />
      </>
    );
  }
  if (selected.kind !== 'resolved') return null;
  const account = read.value;
  const branches = await resolveBranchNames([account.branchId], selected.profile);
  const holder = permissionHolder(selected.profile);
  const branchName = branches.get(account.branchId) ?? `Branch ${shortId(account.branchId)}`;
  const payment =
    account.status === 'OPEN'
      ? paymentAt(holder, selected.context.branch?.id ?? null, account.branchId)
      : 'none';
  const choosesRoute = choosesPayoutRoute(holder, account);
  const transfers = asksTransfers(holder, account) && canAnywhere(holder, MEMBER_VIEW);
  return (
    <>
      <RecordHero
        back={{ href: SHARE_ACCOUNTS_PATH, label: 'Back to share accounts' }}
        avatar={{ kind: 'icon', icon: <AccountBalanceWalletOutlined /> }}
        eyebrow={EYEBROW}
        title={account.accountNumber}
        subtitle={`${account.productName} · ${branchName}`}
        status={<StatusChip value={account.status} />}
        actions={
          (payment === 'ready' || choosesRoute || transfers) && (
            <ShareAccountActions
              accountId={account.id}
              accountNumber={account.accountNumber}
              payHref={
                payment === 'ready' ? sharePaymentPath(account.memberId, account.productId) : null
              }
              transferHref={transfers ? askTransferPath(account.id) : null}
              choosesRoute={choosesRoute}
              payoutRoute={account.payoutRoute}
              contextOrganisationId={selected.context.organization.id}
            />
          )
        }
        note={
          payment === 'select-branch'
            ? `Select ${branchName} to record a payment on this account.`
            : undefined
        }
      />
      <RecordTabs
        label="Share account sections"
        tabs={[
          { href: shareAccountPath(account.id), label: 'Overview' },
          { href: shareStatementPath(account.id), label: 'Statement' },
        ]}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
