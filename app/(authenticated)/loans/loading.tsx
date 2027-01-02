import { RouteSkeleton } from '@/components/data-display/route-skeleton';
import { LOAN_LISTS } from '@/components/shell/loan-lists';

/** The section's lists; its records and forms load in their own shapes. */
export default function Loading() {
  return <RouteSkeleton base="/loans" tabs={LOAN_LISTS} />;
}
