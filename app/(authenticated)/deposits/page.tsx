import { redirect } from 'next/navigation';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { depositsLanding } from '@/modules/deposits/deposits-permissions';

/** Deposits and savings opens on the first of its lists the reader may see. The layout holds the gate. */
export default async function DepositsPage() {
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  redirect(depositsLanding(permissionHolder(selected.profile)));
}
