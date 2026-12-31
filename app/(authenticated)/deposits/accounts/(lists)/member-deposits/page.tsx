import type { Metadata } from 'next';
import {
  AccountListPage,
  type AccountListPageProps,
} from '@/modules/deposits/accounts/components/account-list-page';

export const metadata: Metadata = { title: 'Member deposit accounts' };

export default function MemberDepositAccountsPage(props: AccountListPageProps) {
  return <AccountListPage family="bosa" {...props} />;
}
