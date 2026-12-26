import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

interface TransferHoldingsTableProps {
  rows: readonly { side: string; member: string; branch: string; now: string; after: string }[];
}

/** What both members hold now, and once the transfer is approved. */
export function TransferHoldingsTable({ rows }: TransferHoldingsTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Holdings table">
      <Table aria-label="Holdings" sx={{ minWidth: 640 }}>
        <TableHead>
          <TableRow>
            <TableCell>Side</TableCell>
            <TableCell>Member</TableCell>
            <TableCell>Branch</TableCell>
            <TableCell sx={NUMERIC}>Holds now</TableCell>
            <TableCell sx={NUMERIC}>Holds after</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.side}>
              <TableCell component="th" scope="row">
                {row.side}
              </TableCell>
              <TableCell sx={{ overflowWrap: 'anywhere' }}>{row.member}</TableCell>
              <TableCell>{row.branch}</TableCell>
              <TableCell sx={NUMERIC}>{row.now}</TableCell>
              <TableCell sx={NUMERIC}>{row.after}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
