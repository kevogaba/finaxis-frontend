import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import type { ObligationRow } from '@/modules/payments/receipts/receipt-rules';
import { formatMoney } from '../../products/deposit-product-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

/** What a member owes that their savings can pay. */
export function OwedTable({
  rows,
  currencyCode,
}: {
  rows: readonly ObligationRow[];
  currencyCode: string;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="What they owe table">
      <Table aria-label="What they owe" sx={{ minWidth: 480 }}>
        <TableHead>
          <TableRow>
            <TableCell>What</TableCell>
            <TableCell>Note</TableCell>
            <TableCell sx={NUMERIC}>Due now</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(({ name, note, due }, index) => (
            <TableRow key={`${name}-${String(index)}`}>
              <TableCell component="th" scope="row">
                {name}
              </TableCell>
              <TableCell>{note ?? ''}</TableCell>
              <TableCell sx={NUMERIC}>{formatMoney(due, currencyCode)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
