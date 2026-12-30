import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { formatInstant } from '@/lib/format';
import { formatMoney } from '../../products/deposit-product-rules';
import type { MonthlyAmount } from '../deposit-account-contract';
import { amountStates, monthText, type AmountState } from '../deposit-account-rules';
import { NUMERIC } from './deposit-account-table';

const STATES: Record<AmountState, string> = {
  now: 'Now',
  later: 'Starts later',
  earlier: 'Earlier',
  replaced: 'Replaced by a later one',
};

interface MonthlyAmountTableProps {
  amounts: readonly MonthlyAmount[];
  now: MonthlyAmount | null;
  today: string;
  people: ReadonlyMap<string, string>;
  timeZone: string;
}

/** Every monthly amount the member agreed to. Server Component. */
export function MonthlyAmountTable({
  amounts,
  now,
  today,
  people,
  timeZone,
}: MonthlyAmountTableProps) {
  const states = amountStates(amounts, now, today);
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Monthly amounts table">
      <Table aria-label="Monthly amounts" sx={{ minWidth: 640 }}>
        <TableHead>
          <TableRow>
            <TableCell>From</TableCell>
            <TableCell sx={NUMERIC}>Each month</TableCell>
            <TableCell>Applies</TableCell>
            <TableCell>Recorded</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {amounts.map((amount, index) => {
            const by = amount.createdBy === null ? undefined : people.get(amount.createdBy);
            const { date } = formatInstant(amount.createdAt, timeZone);
            return (
              <TableRow key={amount.id}>
                <TableCell component="th" scope="row">
                  {monthText(fromWireDate(amount.from))}
                </TableCell>
                <TableCell sx={NUMERIC}>
                  {formatMoney(amount.amount, amount.currencyCode)}
                </TableCell>
                <TableCell>{STATES[states[index] ?? 'earlier']}</TableCell>
                <TableCell>{by ? `${date} by ${by}` : date}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
