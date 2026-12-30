import { redirect } from 'next/navigation';
import { paymentsLanding } from '@/modules/payments/payments-permissions';

export default function PaymentsPage() {
  redirect(paymentsLanding());
}
