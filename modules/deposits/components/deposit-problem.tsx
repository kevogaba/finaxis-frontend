import Paper from '@mui/material/Paper';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import type { ProblemView } from '@/lib/api/problem';

/** What a read that failed shows in a card: `null` without the permission. */
export function DepositProblem({
  subject,
  problem,
  description,
}: {
  /** What was looked for, such as `Product`. */
  subject: string;
  problem: ProblemView | null;
  description?: string;
}) {
  return (
    <Paper>
      {problem === null || problem.code === 'forbidden' ? (
        <ForbiddenState description={description} />
      ) : problem.code === 'resource_not_found' ? (
        <EmptyState
          title={`${subject} not found`}
          description="Nothing in your institution has this address."
        />
      ) : (
        <ErrorState problem={problem} />
      )}
    </Paper>
  );
}

/** A whole page whose record can't be read. */
export function DepositProblemPage({
  eyebrow,
  title,
  ...problem
}: {
  eyebrow: string;
  title: string;
  problem: ProblemView | null;
  description?: string;
}) {
  return (
    <>
      <PageHeader eyebrow={eyebrow} title={title} />
      <DepositProblem subject={title} {...problem} />
    </>
  );
}
