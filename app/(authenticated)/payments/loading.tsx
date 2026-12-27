import { PAYMENT_LISTS } from '@/components/shell/payment-lists';
import { RouteSkeleton } from '@/components/data-display/route-skeleton';

export default function Loading() {
  return <RouteSkeleton base="/payments" tabs={PAYMENT_LISTS} />;
}
