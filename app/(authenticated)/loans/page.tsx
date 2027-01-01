import { redirect } from 'next/navigation';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { loansLanding } from '@/modules/lending/loans-permissions';

/** Loans opens on the first of its lists the reader may see. The layout holds the gate. */
export default async function LoansPage() {
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  redirect(loansLanding(permissionHolder(selected.profile)));
}
