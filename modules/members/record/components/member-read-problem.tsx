import { ErrorState } from '@/components/data-display/error-state';
import type { ProblemView } from '@/lib/api/problem';

/** A failed read of a member. The shared words for `data_keys.unavailable` are for the platform's
 * own people, who hold the keys; a member officer is told what it means for this page. */
export function MemberReadProblem({ problem }: { problem: ProblemView }) {
  return (
    <ErrorState
      problem={
        problem.code === 'data_keys.unavailable'
          ? {
              ...problem,
              title: "This member's protected details can't be opened right now.",
              message: 'Try again in a moment, and tell your administrator if it keeps happening.',
            }
          : problem
      }
    />
  );
}
