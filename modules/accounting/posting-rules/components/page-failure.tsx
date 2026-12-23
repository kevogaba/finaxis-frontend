import Paper from '@mui/material/Paper';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import type { ProblemView } from '@/lib/api/problem';

/** A posting-rule page that can't show its content: no permission, or a read that failed. */
export function PageFailure({ title, problem }: { title: string; problem?: ProblemView }) {
  return (
    <>
      <PageHeader eyebrow="Accounting · Posting rules" title={title} />
      <Paper>{problem ? <ErrorState problem={problem} /> : <ForbiddenState />}</Paper>
    </>
  );
}
