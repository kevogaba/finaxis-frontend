import { DepositOpeningsTab } from '@/modules/deposits/openings/components/deposit-openings-tab';

interface OpeningSavingsPageProps {
  params: Promise<{ batchId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default function OpeningSavingsPage(props: OpeningSavingsPageProps) {
  return <DepositOpeningsTab family="savings" {...props} />;
}
