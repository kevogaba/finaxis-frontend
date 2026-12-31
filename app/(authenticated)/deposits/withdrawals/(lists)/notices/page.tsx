import type { Metadata } from 'next';
import {
  WithdrawalListPage,
  type WithdrawalListPageProps,
} from '@/modules/deposits/withdrawals/components/withdrawal-list-page';

export const metadata: Metadata = { title: 'Notice given' };

export default function NoticesPage({ searchParams }: WithdrawalListPageProps) {
  return <WithdrawalListPage notices searchParams={searchParams} />;
}
