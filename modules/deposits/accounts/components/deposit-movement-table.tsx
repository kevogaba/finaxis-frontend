import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { StatusChip } from '@/components/data-display/status-chip';
import { formatBusinessDate } from '@/lib/format';
import type { DepositMovement } from '../deposit-account-contract';
import { inOut, isUndone, MOVEMENT_LABELS } from '../deposit-account-rules';
import { NUMERIC } from './deposit-account-table';

/** One page of what moved an account, the newest first. Server Component. */
export function DepositMovementTable({ movements }: { movements: readonly DepositMovement[] }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Movements table">
      <Table aria-label="Movements" sx={{ minWidth: 560 }}>
        <TableHead>
          <TableRow>
            <TableCell>Date</TableCell>
            <TableCell>What happened</TableCell>
            <TableCell sx={NUMERIC}>In</TableCell>
            <TableCell sx={NUMERIC}>Out</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {movements.map((movement) => {
            const amount = inOut(movement.amount, movement.currencyCode);
            return (
              <TableRow key={movement.id}>
                <TableCell component="th" scope="row">
                  {formatBusinessDate(movement.valueDate, 'short')}
                </TableCell>
                <TableCell>
                  <Typography variant="body2" component="span" sx={{ mr: 2 }}>
                    {MOVEMENT_LABELS[movement.type]}
                  </Typography>
                  {isUndone(movement) && (
                    <StatusChip value="REVERSED" label="Undone since" tone="default" />
                  )}
                </TableCell>
                <TableCell sx={NUMERIC}>{amount.in}</TableCell>
                <TableCell sx={NUMERIC}>{amount.out}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
