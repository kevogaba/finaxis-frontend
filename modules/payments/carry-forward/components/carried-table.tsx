import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatBusinessDate, formatInstant } from '@/lib/format';
import type { Carried } from '../carry-contract';
import type { NamedSubject } from '../carry-service';

export interface CarriedRow {
  carried: Carried;
  subject: NamedSubject;
}

/** What stayed open when a day ended, the latest first. */
export function CarriedTable({
  rows,
  person,
  timeZone,
}: {
  rows: readonly CarriedRow[];
  person: (id: string) => string;
  timeZone: string;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Left for the next day table">
      <Table aria-label="Left for the next day" sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>What</TableCell>
            <TableCell>Day</TableCell>
            <TableCell>Reason</TableCell>
            <TableCell>By</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(({ carried, subject }) => {
            const { date, time } = formatInstant(carried.createdAt, timeZone);
            return (
              <TableRow key={carried.id}>
                <TableCell component="th" scope="row" sx={{ maxWidth: 320 }}>
                  {subject.href === undefined ? (
                    subject.name
                  ) : (
                    <Link
                      component={NextLink}
                      href={subject.href}
                      variant="body2"
                      sx={{ fontWeight: 700 }}
                    >
                      {subject.name}
                      <LinkPendingIndicator />
                    </Link>
                  )}
                </TableCell>
                <TableCell>{formatBusinessDate(carried.date, 'short')}</TableCell>
                <TableCell sx={{ maxWidth: 360, overflowWrap: 'anywhere' }}>
                  {carried.reason ?? 'Not recorded'}
                </TableCell>
                <TableCell>
                  {person(carried.createdBy)}, {date} · {time}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
