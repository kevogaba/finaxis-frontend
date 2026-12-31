import type { Metadata } from 'next';
import {
  AccountListPage,
  type AccountListPageProps,
} from '@/modules/deposits/accounts/components/account-list-page';

export const metadata: Metadata = { title: 'Savings accounts' };

export default function SavingsAccountsPage(props: AccountListPageProps) {
  return <AccountListPage family="savings" {...props} />;
}
