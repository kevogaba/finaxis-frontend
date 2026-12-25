import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import type { ProblemView } from '@/lib/api/problem';

/** Requests that can't be read. Without a business date nothing can be late, so none is listed. */
export const RequestProblem = ({ problem }: { problem: ProblemView }) =>
  problem.code === 'member.business_date_missing' ? (
    <EmptyState
      title="No business date yet"
      description="Data requests need the institution's business date. Ask your administrator to open it."
    />
  ) : (
    <ErrorState problem={problem} />
  );
