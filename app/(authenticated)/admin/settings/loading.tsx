import { RouteSkeleton } from '@/components/data-display/route-skeleton';

export default function Loading() {
  return (
    <RouteSkeleton base="/admin/settings" root="overview" tabs={['/admin/settings/requests']} />
  );
}
