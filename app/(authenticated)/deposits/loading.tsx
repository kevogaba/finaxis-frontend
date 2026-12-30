import { RouteSkeleton } from '@/components/data-display/route-skeleton';
import { DEPOSIT_LISTS } from '@/components/shell/deposit-lists';

/** The section's lists; its records and forms load in their own shapes. */
export default function Loading() {
  return <RouteSkeleton base="/deposits" tabs={DEPOSIT_LISTS} />;
}
