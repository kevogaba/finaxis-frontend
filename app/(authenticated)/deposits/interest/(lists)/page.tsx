import type { Metadata } from 'next';
import {
  InterestListPage,
  type InterestListPageProps,
} from '@/modules/deposits/interest/components/interest-list-page';

export const metadata: Metadata = { title: 'Yearly interest' };

export default function YearlyInterestPage({ searchParams }: InterestListPageProps) {
  return <InterestListPage kind="YEAR" searchParams={searchParams} />;
}
