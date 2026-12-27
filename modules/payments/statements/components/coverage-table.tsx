import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { StatusChip } from '@/components/data-display/status-chip';
import { formatBusinessDate } from '@/lib/format';
import type { AccountCoverage } from '../statement-service';

/** How far the statements go of the accounts that owe one every working day. */
export function CoverageTable({ rows }: { rows: readonly AccountCoverage[] }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Accounts today table">
      <Table aria-label="Accounts today" sx={{ minWidth: 480 }}>
        <TableHead>
          <TableRow>
            <TableCell>Account</TableCell>
            <TableCell>Imported up to</TableCell>
            <TableCell>Today</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(({ account, coverage }) => (
            <TableRow key={account.id}>
              <TableCell component="th" scope="row">
                {account.name}
              </TableCell>
              <TableCell>
                {coverage === null
                  ? 'Couldn’t be read'
                  : coverage.upTo === null
                    ? 'Nothing yet'
                    : formatBusinessDate(coverage.upTo, 'short')}
              </TableCell>
              <TableCell>
                {coverage === null ? (
                  '—'
                ) : (
                  <StatusChip
                    value={coverage.coversToday ? 'DONE' : 'MISSING'}
                    label={coverage.coversToday ? 'Imported' : 'Statement missing'}
                    tone={coverage.coversToday ? 'success' : 'warning'}
                  />
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
