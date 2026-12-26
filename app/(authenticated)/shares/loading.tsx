import { RouteSkeleton } from '@/components/data-display/route-skeleton';
import { SHARE_LISTS } from '@/components/shell/share-lists';

/** The section's lists; its records and forms load in their own shapes. */
export default function Loading() {
  return <RouteSkeleton base="/shares" tabs={SHARE_LISTS} />;
}
