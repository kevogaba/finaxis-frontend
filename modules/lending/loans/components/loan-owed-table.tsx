import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import type { Loan } from '../loan-contract';
import { isLate, overdueOf, owedRows, roundedMoney } from '../loan-rules';
import { NUMERIC } from './loan-table';

const TOTAL = { fontWeight: 700 } as const;

/** What is owed of each part of a loan, and what of it is due by now. Server Component. */
export function LoanOwedTable({ loan }: { loan: Loan }) {
  const money = (amount: string) => roundedMoney(amount, loan.currencyCode);
  return (
    <TableContainer tabIndex={0} role="region" aria-label="What is owed table">
      <Table aria-label="What is owed" sx={{ minWidth: 480 }}>
        <TableHead>
          <TableRow>
            <TableCell>Part</TableCell>
            <TableCell sx={NUMERIC}>Owed</TableCell>
            <TableCell sx={NUMERIC}>{isLate(loan) ? 'Overdue' : 'Due now'}</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {owedRows(loan).map(({ label, owed, due }) => (
            <TableRow key={label}>
              <TableCell component="th" scope="row">
                {label}
              </TableCell>
              <TableCell sx={NUMERIC}>{money(owed)}</TableCell>
              <TableCell sx={NUMERIC}>{money(due)}</TableCell>
            </TableRow>
          ))}
          <TableRow>
            <TableCell component="th" scope="row" sx={TOTAL}>
              In all
            </TableCell>
            <TableCell sx={{ ...NUMERIC, ...TOTAL }}>{money(loan.owed.total)}</TableCell>
            <TableCell sx={{ ...NUMERIC, ...TOTAL }}>{money(overdueOf(loan))}</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </TableContainer>
  );
}
