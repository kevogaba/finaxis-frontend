import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { StatusChip } from '@/components/data-display/status-chip';
import NextLink from '@/components/navigation/next-link';
import { formatBusinessDate, formatInstant, shortId } from '@/lib/format';
import type { TillSession } from '../till-contract';
import { dayPath, dayState, differenceText } from '../till-rules';

/** One page of a till's days, the newest first. */
export function TillDaysTable({
  sessions,
  currencyCode,
  people,
  timeZone,
}: {
  sessions: readonly TillSession[];
  currencyCode: string;
  people: ReadonlyMap<string, string>;
  timeZone: string;
}) {
  const time = (instant: string | null) =>
    instant === null ? '—' : formatInstant(instant, timeZone).time;
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Days table">
      <Table aria-label="Days" sx={{ minWidth: 720 }}>
        <TableHead>
          <TableRow>
            <TableCell>Date</TableCell>
            <TableCell>Held by</TableCell>
            <TableCell>Opened</TableCell>
            <TableCell>Closed</TableCell>
            <TableCell>Difference</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {sessions.map((session) => {
            const state = dayState(session);
            return (
              <TableRow key={session.id}>
                <TableCell component="th" scope="row">
                  <Link component={NextLink} href={dayPath(session.tillId, session.id)}>
                    {formatBusinessDate(session.businessDate, 'short')}
                  </Link>
                </TableCell>
                <TableCell>{people.get(session.tellerId) ?? shortId(session.tellerId)}</TableCell>
                <TableCell>{time(session.openedAt)}</TableCell>
                <TableCell>{time(session.closedAt)}</TableCell>
                <TableCell>
                  {differenceText(session.difference, currencyCode) ?? 'Not counted'}
                </TableCell>
                <TableCell>
                  <StatusChip value={session.status} label={state.label} tone={state.tone} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
