import { redirect } from 'next/navigation';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { sharesLanding } from '@/modules/shares/shares-permissions';

/** Shares opens on the first of its lists the reader may see. The layout holds the gate. */
export default async function SharesPage() {
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  redirect(sharesLanding(permissionHolder(selected.profile)));
}
