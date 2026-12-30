import type { Metadata } from 'next';
import {
  WithdrawalListPage,
  type WithdrawalListPageProps,
} from '@/modules/deposits/withdrawals/components/withdrawal-list-page';

export const metadata: Metadata = { title: 'Withdrawals' };

export default function WithdrawalsPage({ searchParams }: WithdrawalListPageProps) {
  return <WithdrawalListPage notices={false} searchParams={searchParams} />;
}
