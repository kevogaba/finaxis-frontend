import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { StatusChip } from '@/components/data-display/status-chip';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatBusinessDate, formatInstant, shortId } from '@/lib/format';
import type { DayOverride } from '../override-contract';
import { OVERRIDE_LABELS, OVERRIDE_TONES, overridePath } from '../override-rules';
import { problemName } from '../readiness-rules';

/** The requests to end a day with things unfinished, the newest day first. */
export function OverrideTable({
  overrides,
  names,
  timeZone,
}: {
  overrides: readonly DayOverride[];
  names: ReadonlyMap<string, string>;
  timeZone: string;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Requests to end a day anyway table">
      <Table aria-label="Requests to end a day anyway" sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>Day</TableCell>
            <TableCell>Left unfinished</TableCell>
            <TableCell>Asked by</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {overrides.map(({ id, date, failedChecks, proposedBy, proposedAt, status }) => {
            const asked = formatInstant(proposedAt, timeZone);
            return (
              <TableRow key={id}>
                <TableCell component="th" scope="row">
                  <Link
                    component={NextLink}
                    href={overridePath(id)}
                    variant="body2"
                    sx={{ fontWeight: 700 }}
                  >
                    {formatBusinessDate(date, 'short')}
                    <LinkPendingIndicator />
                  </Link>
                </TableCell>
                <TableCell sx={{ maxWidth: 360 }}>
                  {failedChecks.map(problemName).join('; ')}
                </TableCell>
                <TableCell>
                  {names.get(proposedBy) ?? shortId(proposedBy)}, {asked.date} · {asked.time}
                </TableCell>
                <TableCell>
                  <StatusChip
                    value={status}
                    label={OVERRIDE_LABELS[status]}
                    tone={OVERRIDE_TONES[status]}
                  />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
