import Paper from '@mui/material/Paper';
import { EmptyState } from '@/components/data-display/empty-state';
import { withdrawalRefusals } from '../withdrawal-rules';

/** Shown instead of a form that could only be refused. */
export function WithdrawalRefused({ refusals }: { refusals: readonly string[] }) {
  return (
    <Paper>
      <EmptyState
        title="Nothing can be taken out now"
        description={withdrawalRefusals(refusals).join(' ')}
      />
    </Paper>
  );
}

/** A withdrawal posts into its branch's books, so that branch has to be the selected one. */
export function SelectBranchFirst({ branch }: { branch: string }) {
  return (
    <Paper>
      <EmptyState
        title="Select another branch first"
        description={`This account is kept at ${branch}. Select that branch at the top of the page, then come back.`}
      />
    </Paper>
  );
}
