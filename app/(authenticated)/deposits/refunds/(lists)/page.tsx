import type { Metadata } from 'next';
import {
  RefundListPage,
  type LeavingListPageProps,
} from '@/modules/deposits/leaving/components/leaving-list-page';

export const metadata: Metadata = { title: 'Refunds' };

export default function RefundsPage({ searchParams }: LeavingListPageProps) {
  return <RefundListPage searchParams={searchParams} />;
}
