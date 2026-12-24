import { RouteSkeleton } from '@/components/data-display/route-skeleton';

export default function Loading() {
  return (
    <RouteSkeleton
      base="/accounting/accounts"
      tabs={[
        '/accounting/accounts/unclassified',
        '/accounting/accounts/balance-watch',
        '/accounting/accounts/templates',
      ]}
    />
  );
}
