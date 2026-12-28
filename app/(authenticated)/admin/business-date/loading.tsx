import { RouteSkeleton } from '@/components/data-display/route-skeleton';

export default function Loading() {
  return (
    <RouteSkeleton
      base="/admin/business-date"
      root="record"
      tabs={['/admin/business-date/overrides']}
    />
  );
}
