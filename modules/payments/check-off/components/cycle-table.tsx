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
import { formatCash } from '../../tills/till-rules';
import type { Cycle } from '../cycle-contract';
import { CYCLE_STATUS_LABELS, CYCLE_TONES, cyclePath, monthOf } from '../cycle-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

/** The months of the employers, the latest first. */
export function CycleTable({
  cycles,
  employerName,
}: {
  cycles: readonly Cycle[];
  employerName: (employerId: string) => string;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Check-off table">
      <Table aria-label="Check-off" sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>Employer</TableCell>
            <TableCell>Month</TableCell>
            <TableCell sx={NUMERIC}>Asked for</TableCell>
            <TableCell sx={NUMERIC}>Left out</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {cycles.map(({ id, employerId, period, currencyCode, status, list }) => (
            <TableRow key={id}>
              <TableCell component="th" scope="row">
                <Link
                  component={NextLink}
                  href={cyclePath(id)}
                  variant="body2"
                  sx={{ fontWeight: 700 }}
                >
                  {employerName(employerId)}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell>{monthOf(period)}</TableCell>
              <TableCell sx={NUMERIC}>
                {list === null ? '—' : formatCash(list.amount, currencyCode)}
              </TableCell>
              <TableCell sx={NUMERIC}>
                {list === null ? '—' : list.excludedCount.toLocaleString('en')}
              </TableCell>
              <TableCell>
                <StatusChip
                  value={status}
                  label={CYCLE_STATUS_LABELS[status]}
                  tone={CYCLE_TONES[status]}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
