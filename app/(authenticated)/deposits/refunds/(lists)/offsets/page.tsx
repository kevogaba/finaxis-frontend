import type { Metadata } from 'next';
import {
  OffsetListPage,
  type LeavingListPageProps,
} from '@/modules/deposits/leaving/components/leaving-list-page';

export const metadata: Metadata = { title: 'Loan offsets' };

export default function OffsetsPage({ searchParams }: LeavingListPageProps) {
  return <OffsetListPage searchParams={searchParams} />;
}
