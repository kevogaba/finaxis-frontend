import type { Metadata } from 'next';
import { EditApplicationPage } from '@/modules/lending/applications/edit-page';

export const metadata: Metadata = { title: 'Change the income' };

export default async function EditIncomePage({
  params,
}: {
  params: Promise<{ applicationId: string }>;
}) {
  return <EditApplicationPage applicationId={(await params).applicationId} part="income" />;
}
