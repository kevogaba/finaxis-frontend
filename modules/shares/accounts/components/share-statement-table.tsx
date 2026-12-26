import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { formatBusinessDate } from '@/lib/format';
import { formatShareAmount } from '../../products/share-product-rules';
import type { ShareStatement } from '../share-account-contract';
import { inOut, MOVEMENT_LABELS } from '../share-account-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

interface ShareStatementTableProps {
  statement: ShareStatement;
  /** Whether this is the window's first page; a later one starts with what it brings forward. */
  firstPage: boolean;
}

/** One page of a statement, the oldest first, between the balances before and after it. Server
 * Component. */
export function ShareStatementTable({ statement, firstPage }: ShareStatementTableProps) {
  const { currencyCode, lines } = statement;
  const money = (amount: string) => formatShareAmount(amount, currencyCode);
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Statement table">
      <Table aria-label="Statement" sx={{ minWidth: 720 }}>
        <TableHead>
          <TableRow>
            <TableCell>Date</TableCell>
            <TableCell>What happened</TableCell>
            <TableCell sx={NUMERIC}>In</TableCell>
            <TableCell sx={NUMERIC}>Out</TableCell>
            <TableCell sx={NUMERIC}>Balance</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          <TableRow>
            <TableCell component="th" scope="row" colSpan={4}>
              {firstPage ? 'Balance at the start' : 'Balance brought forward'}
            </TableCell>
            <TableCell sx={NUMERIC}>{money(statement.openingBalance)}</TableCell>
          </TableRow>
          {lines.map((line) => {
            const amount = inOut(line.amount, currencyCode);
            return (
              <TableRow key={line.movementId}>
                <TableCell component="th" scope="row">
                  {formatBusinessDate(line.valueDate, 'short')}
                </TableCell>
                <TableCell>{MOVEMENT_LABELS[line.type]}</TableCell>
                <TableCell sx={NUMERIC}>{amount.in}</TableCell>
                <TableCell sx={NUMERIC}>{amount.out}</TableCell>
                <TableCell sx={NUMERIC}>{money(line.balance)}</TableCell>
              </TableRow>
            );
          })}
          <TableRow>
            <TableCell component="th" scope="row" colSpan={4} sx={{ fontWeight: 700 }}>
              {statement.nextCursor === null ? 'Balance at the end' : 'Balance carried forward'}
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
