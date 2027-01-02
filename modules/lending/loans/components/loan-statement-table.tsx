import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { formatBusinessDate } from '@/lib/format';
import { formatMoney } from '../../products/loan-product-rules';
import type { LoanStatement } from '../loan-contract';
import { addedRepaid, MOVEMENT_LABELS } from '../loan-rules';
import { NUMERIC } from './loan-table';

interface LoanStatementTableProps {
  statement: LoanStatement;
  /** Whether this is the window's first page; a later one starts with what it brings forward. */
  firstPage: boolean;
}

/** One page of a loan's statement, the oldest first, between what was owed before and after it. */
export function LoanStatementTable({ statement, firstPage }: LoanStatementTableProps) {
  const { currencyCode, lines } = statement;
  const money = (amount: string) => formatMoney(amount, currencyCode);
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Statement table">
      <Table aria-label="Statement" sx={{ minWidth: 720 }}>
        <TableHead>
          <TableRow>
            <TableCell>Date</TableCell>
            <TableCell>What happened</TableCell>
            <TableCell sx={NUMERIC}>Added</TableCell>
            <TableCell sx={NUMERIC}>Repaid</TableCell>
            <TableCell sx={NUMERIC}>Still owed</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          <TableRow>
            <TableCell component="th" scope="row" colSpan={4}>
              {firstPage ? 'Owed at the start' : 'Brought forward'}
            </TableCell>
            <TableCell sx={NUMERIC}>{money(statement.openingBalance)}</TableCell>
          </TableRow>
          {lines.map((line) => {
            const { added, repaid } = addedRepaid(line.amount, currencyCode);
            return (
              <TableRow key={line.movementId}>
                <TableCell component="th" scope="row">
                  {formatBusinessDate(line.valueDate, 'short')}
                </TableCell>
                <TableCell>{MOVEMENT_LABELS[line.type]}</TableCell>
                <TableCell sx={NUMERIC}>{added}</TableCell>
                <TableCell sx={NUMERIC}>{repaid}</TableCell>
                <TableCell sx={NUMERIC}>{money(line.balance)}</TableCell>
              </TableRow>
            );
          })}
          <TableRow>
            <TableCell component="th" scope="row" colSpan={4} sx={{ fontWeight: 700 }}>
              {statement.nextCursor === null ? 'Owed at the end' : 'Carried forward'}
            </TableCell>
            <TableCell sx={{ ...NUMERIC, fontWeight: 700 }}>
              {money(statement.closingBalance)}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </TableContainer>
  );
}
