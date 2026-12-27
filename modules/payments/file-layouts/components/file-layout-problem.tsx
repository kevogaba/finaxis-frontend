import Paper from '@mui/material/Paper';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import type { ProblemView } from '@/lib/api/problem';

/** A layout's page when the layout can't be read: `null` without the permission to view it. */
export function FileLayoutProblem({
  title,
  problem,
}: {
  title: string;
  problem: ProblemView | null;
}) {
  return (
    <>
      <PageHeader eyebrow="Payments · File layouts" title={title} />
      <Paper>
        {problem === null || problem.code === 'forbidden' ? (
          <ForbiddenState />
        ) : (
          <ErrorState problem={problem} />
        )}
      </Paper>
    </>
  );
}
