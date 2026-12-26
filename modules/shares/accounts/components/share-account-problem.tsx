import Paper from '@mui/material/Paper';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import type { ProblemView } from '@/lib/api/problem';

/** A failed read of an account: a branch-scoped reader gets a 403, never a 404, for one they can't
 * reach. */
export function ShareAccountProblem({ problem }: { problem: ProblemView }) {
  return (
    <Paper>
      {problem.code === 'forbidden' ? (
        <ForbiddenState description="You don't have access to this share account." />
      ) : (
        <ErrorState problem={problem} />
      )}
    </Paper>
  );
}
