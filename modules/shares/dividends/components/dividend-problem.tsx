import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import Paper from '@mui/material/Paper';
import type { ProblemView } from '@/lib/api/problem';

/** A dividend page that has nothing to show: `null` for one this person's role doesn't open. */
export function DividendProblem({
  title,
  problem,
  description = "Your role doesn't let you see dividends.",
}: {
  title: string;
  problem: ProblemView | null;
  description?: string;
}) {
  return (
    <>
      <PageHeader eyebrow="Shares" title={title} />
      <Paper>
        {problem === null || problem.code === 'forbidden' ? (
          <ForbiddenState description={description} />
        ) : (
          <ErrorState problem={problem} />
        )}
      </Paper>
    </>
  );
}
