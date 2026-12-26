import { RouteSkeleton } from '@/components/data-display/route-skeleton';

/** The section's lists; its records and forms load in their own shapes. */
const LISTS: readonly string[] = ['/shares/accounts', '/shares/products'];

export default function Loading() {
  return <RouteSkeleton base="/shares" tabs={LISTS} />;
}
