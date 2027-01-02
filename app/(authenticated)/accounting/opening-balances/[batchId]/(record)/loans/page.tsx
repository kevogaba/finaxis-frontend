import { LoanOpeningsTab } from '@/modules/lending/openings/components/loan-openings-tab';

interface OpeningLoansPageProps {
  params: Promise<{ batchId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default function OpeningLoansPage(props: OpeningLoansPageProps) {
  return <LoanOpeningsTab {...props} />;
}
