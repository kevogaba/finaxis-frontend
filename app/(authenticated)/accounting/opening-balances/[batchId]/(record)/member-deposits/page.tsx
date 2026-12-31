import { DepositOpeningsTab } from '@/modules/deposits/openings/components/deposit-openings-tab';

interface OpeningMemberDepositsPageProps {
  params: Promise<{ batchId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default function OpeningMemberDepositsPage(props: OpeningMemberDepositsPageProps) {
  return <DepositOpeningsTab family="bosa" {...props} />;
}
