import { redirect } from 'next/navigation';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { paymentsLanding } from '@/modules/payments/payments-permissions';

export default async function PaymentsPage() {
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  redirect(paymentsLanding(permissionHolder(selected.profile)));
}
