import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatBusinessDate, formatInstant } from '@/lib/format';
import { personLabel } from '../../exchange-rates/rate-rules';
import type { RevaluationRun } from '../revaluation-contract';
import { REVALUATIONS_PATH } from '../revaluation-rules';

interface RunsTableProps {
  runs: readonly RevaluationRun[];
  /** User id to name; one that is missing reads "Another member". */
  names: ReadonlyMap<string, string>;
  callerId: string;
  timeZone: string;
}

/** One page of revaluation runs, newest first; the date links to the run's record. */
export function RunsTable({ runs, names, callerId, timeZone }: RunsTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="FX revaluations table">
      <Table aria-label="FX revaluations" sx={{ minWidth: 720 }}>
        <TableHead>
          <TableRow>
            <TableCell>Period ending</TableCell>
            <TableCell align="right">Run</TableCell>
            <TableCell align="right">Balances adjusted</TableCell>
            <TableCell align="right">Journals posted</TableCell>
            <TableCell>Run by</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {runs.map((run) => {
            const when = formatInstant(run.createdAt, timeZone);
            return (
              <TableRow key={run.id}>
                <TableCell>
                  <Link
                    component={NextLink}
                    href={`${REVALUATIONS_PATH}/${run.id}`}
                    variant="body2"
                    sx={{ fontWeight: 700 }}
                  >
                    {formatBusinessDate(run.revaluationDate, 'short')}
                    <LinkPendingIndicator />
                  </Link>
                </TableCell>
                <TableCell align="right">{run.runNumber}</TableCell>
                <TableCell align="right">{`${run.linesAdjusted} of ${run.linesConsidered}`}</TableCell>
                <TableCell align="right">{run.journalsPosted}</TableCell>
                <TableCell>
                  <Typography variant="body2">
                    {personLabel(run.createdBy, callerId, names)}
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{ display: 'block', color: 'text.secondary', whiteSpace: 'nowrap' }}
                  >
                    {when.date}, {when.time}
                  </Typography>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
