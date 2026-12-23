import { RouteSkeleton } from '@/components/data-display/route-skeleton';

export default function Loading() {
  return (
    <RouteSkeleton
      base="/accounting/exchange-rates"
      tabs={['/accounting/exchange-rates/tolerances']}
    />
  );
}
