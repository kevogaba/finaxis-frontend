import type { Metadata } from 'next';
import { DepositImportPage } from '@/modules/deposits/openings/components/deposit-import-page';
import { OPENING_WORDS } from '@/modules/deposits/openings/deposit-opening-rules';

export const metadata: Metadata = { title: OPENING_WORDS.savings.load };

interface LoadSavingsPageProps {
  params: Promise<{ batchId: string }>;
}

export default function LoadSavingsPage({ params }: LoadSavingsPageProps) {
  return <DepositImportPage family="savings" params={params} />;
}
