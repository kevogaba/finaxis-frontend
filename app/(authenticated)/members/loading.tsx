import { RouteSkeleton } from '@/components/data-display/route-skeleton';
import { MEMBER_LISTS } from '@/components/shell/member-lists';

export default function Loading() {
  return <RouteSkeleton base="/members" tabs={MEMBER_LISTS} />;
}
