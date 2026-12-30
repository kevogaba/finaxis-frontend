import type { Metadata } from 'next';
import { DepositImportPage } from '@/modules/deposits/openings/components/deposit-import-page';
import { OPENING_WORDS } from '@/modules/deposits/openings/deposit-opening-rules';

export const metadata: Metadata = { title: OPENING_WORDS.bosa.load };

interface LoadMemberDepositsPageProps {
  params: Promise<{ batchId: string }>;
}

export default function LoadMemberDepositsPage({ params }: LoadMemberDepositsPageProps) {
  return <DepositImportPage family="bosa" params={params} />;
}
