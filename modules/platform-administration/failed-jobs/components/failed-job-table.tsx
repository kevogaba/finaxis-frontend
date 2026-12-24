import Box from '@mui/material/Box';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { formatInstant } from '@/lib/format';
import type { FailedJob } from '../failed-job-contract';
import { failureText, jobKindLabel } from '../failed-job-rules';
import { FailedJobRowActions } from './failed-job-row-actions';

interface FailedJobTableProps {
  jobs: readonly FailedJob[];
  /** Whether the caller may run them again (`background_job.rerun` with its view). */
  canRerun: boolean;
  contextOrganisationId?: string;
}

/** A sentence with the platform's own code under it, which is what the logs and runbook name. */
function Coded({ text, code }: { text: string | null; code: string }) {
  return (
    <>
      {text !== null && <Typography variant="body2">{text}</Typography>}
      <Typography
        variant={text === null ? 'body2' : 'caption'}
        sx={{
          color: text === null ? undefined : 'text.secondary',
          display: 'block',
          overflowWrap: 'anywhere',
        }}
      >
        {code}
      </Typography>
    </>
  );
}

/** Times are UTC: the jobs belong to every institution, so no one zone is theirs. */
export function FailedJobTable({ jobs, canRerun, contextOrganisationId }: FailedJobTableProps) {
  return (
    <Box role="region" aria-label="Failed jobs table" tabIndex={0} sx={{ overflowX: 'auto' }}>
      <Table size="small" aria-label="Failed jobs" sx={{ minWidth: 960 }}>
        <TableHead>
          <TableRow>
            <TableCell>Job</TableCell>
            <TableCell>Failure</TableCell>
            <TableCell>Last failed</TableCell>
            <TableCell align="right">Failures</TableCell>
            {canRerun && <TableCell align="right">Actions</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {jobs.map((job) => {
            const { date, time } = formatInstant(job.failedAt, 'UTC');
            const failedAt = `${date}, ${time} UTC`;
            const label = jobKindLabel(job.kind);
            return (
              <TableRow key={job.id}>
                <TableCell>
                  <Coded text={label} code={job.kind} />
                </TableCell>
                <TableCell>
                  <Coded text={failureText(job.failure)} code={job.failure} />
                </TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>{failedAt}</TableCell>
                <TableCell align="right">{job.failures}</TableCell>
                {canRerun && (
                  <TableCell align="right">
                    <FailedJobRowActions
                      jobId={job.id}
                      kind={job.kind}
                      kindLabel={label}
                      failedAtLabel={failedAt}
                      contextOrganisationId={contextOrganisationId}
                    />
                  </TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Box>
  );
}
