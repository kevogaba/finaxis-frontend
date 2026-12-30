import Paper from '@mui/material/Paper';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import type { ProblemView } from '@/lib/api/problem';

/** An account's page when what it shows can't be read: `null` without the permission. */
export function SettlementAccountProblem({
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
      <PageHeader eyebrow="Payments · Bank accounts and floats" title={title} />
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
