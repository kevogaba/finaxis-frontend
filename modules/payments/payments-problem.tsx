import Paper from '@mui/material/Paper';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import type { ProblemView } from '@/lib/api/problem';

/** A page of Payments when what it shows can't be read: `null` without the permission. */
export function PaymentsProblem({
  section,
  title,
  problem,
  heading,
  description,
}: {
  /** The part of the workspace the page is in, as in "Tills and cash". */
  section: string;
  title: string;
  problem: ProblemView | null;
  /** What can't be done, when it isn't for want of a permission. */
  heading?: string;
  description?: string;
}) {
  return (
    <>
      <PageHeader eyebrow={`Payments · ${section}`} title={title} />
      <Paper>
        {problem === null || problem.code === 'forbidden' ? (
          <ForbiddenState title={heading} description={description} />
        ) : (
          <ErrorState problem={problem} />
        )}
      </Paper>
    </>
  );
}
