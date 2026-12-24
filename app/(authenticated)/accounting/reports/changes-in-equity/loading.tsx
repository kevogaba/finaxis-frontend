import { PageSkeleton } from '@/components/data-display/page-skeletons';

/** A report is a filtered table, not a record. */
export default function Loading() {
  return <PageSkeleton shape="list" />;
}
