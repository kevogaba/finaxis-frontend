import Paper from '@mui/material/Paper';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import type { ProblemView } from '@/lib/api/problem';

/** A page of a product when what it shows can't be read: `null` without the permission. */
export function ShareProductProblem({
  title,
  problem,
  description,
}: {
  title: string;
  problem: ProblemView | null;
  description?: string;
}) {
  return (
    <>
      <PageHeader eyebrow="Shares · Products" title={title} />
      <Paper>
        {problem === null || problem.code === 'forbidden' ? (
          <ForbiddenState description={description} />
        ) : problem.code === 'resource_not_found' ? (
          <EmptyState
            title={`${title} not found`}
            description="Nothing in your institution has this address."
          />
        ) : (
          <ErrorState problem={problem} />
        )}
      </Paper>
    </>
  );
}
