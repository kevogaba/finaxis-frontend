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
import { formatInstant } from '@/lib/format';
import { personLabel } from '../rate-rules';
import type { Tolerance } from '../tolerance-contract';
import { ageText, bandText, TOLERANCES_PATH, toleranceTitle } from '../tolerance-rules';
import { ToleranceStatusChip } from './exchange-rate-status-chip';

interface TolerancesTableProps {
  tolerances: readonly Tolerance[];
  /** User id to name; one that is missing reads "Another member". */
  names: ReadonlyMap<string, string>;
  callerId: string;
  timeZone: string;
  caption?: string;
}

/** One page of tolerances, newest proposal first. Server Component. */
export function TolerancesTable({
  tolerances,
  names,
  callerId,
  timeZone,
  caption = 'Tolerances',
}: TolerancesTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label={`${caption} table`}>
      <Table aria-label={caption} sx={{ minWidth: 820 }}>
        <TableHead>
          <TableRow>
            <TableCell>Tolerance</TableCell>
            <TableCell>Band</TableCell>
            <TableCell>Approved rate can be</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Proposed by</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {tolerances.map((tolerance) => {
            const proposed = formatInstant(tolerance.proposedAt, timeZone);
            return (
              <TableRow key={tolerance.id}>
                <TableCell>
                  <Link
                    component={NextLink}
                    href={`${TOLERANCES_PATH}/${tolerance.id}`}
                    variant="body2"
                    sx={{ fontWeight: 700 }}
                  >
                    {toleranceTitle(tolerance)}
                    <LinkPendingIndicator />
                  </Link>
                </TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                  {bandText(tolerance)}
                </TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>{ageText(tolerance)}</TableCell>
                <TableCell>
                  <ToleranceStatusChip status={tolerance.status} />
                </TableCell>
                <TableCell>
                  <Typography variant="body2">
                    {personLabel(tolerance.proposedBy, callerId, names)}
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{ display: 'block', color: 'text.secondary', whiteSpace: 'nowrap' }}
                  >
                    {proposed.date}, {proposed.time}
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
