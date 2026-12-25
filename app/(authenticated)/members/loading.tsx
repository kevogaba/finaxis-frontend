import { RouteSkeleton } from '@/components/data-display/route-skeleton';

export default function Loading() {
  return <RouteSkeleton base="/members" tabs={['/members/applications', '/members/employers']} />;
}
