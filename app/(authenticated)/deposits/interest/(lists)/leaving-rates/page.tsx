import type { Metadata } from 'next';
import {
  InterestListPage,
  type InterestListPageProps,
} from '@/modules/deposits/interest/components/interest-list-page';

export const metadata: Metadata = { title: 'Rate for people who leave' };

export default function LeavingRatesPage({ searchParams }: InterestListPageProps) {
  return <InterestListPage kind="INTERIM" searchParams={searchParams} />;
}
