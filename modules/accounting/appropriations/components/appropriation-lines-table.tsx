import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { formatAmount } from '@/lib/accounting/money';
import { shortId } from '@/lib/format';
import { APPROPRIATION_LINE_KINDS, labelFor } from '../../reference-data';
import type { AppropriationLine } from '../appropriation-contract';
import { linesTotal } from '../appropriation-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;
const TOTAL = { fontWeight: 700, borderBottom: 0 } as const;

interface AppropriationLinesTableProps {
  lines: readonly AppropriationLine[];
  /** The account of each line by id; a missing one shows a short id. */
  accounts: Readonly<Record<string, { code: string; name: string } | undefined>>;
  currency: string;
}

/** Where the surplus goes, and what it takes out of retained earnings altogether. */
export function AppropriationLinesTable({
  lines,
  accounts,
  currency,
}: AppropriationLinesTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Transfers table">
      <Table aria-label="Transfers" sx={{ minWidth: 560 }}>
        <TableHead>
          <TableRow>
            <TableCell>Transfer</TableCell>
            <TableCell>Account</TableCell>
            <TableCell sx={NUMERIC}>Amount</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {lines.map((line) => {
            const account = accounts[line.accountId];
            return (
              <TableRow key={line.lineNumber}>
                <TableCell>{labelFor(APPROPRIATION_LINE_KINDS, line.kind)}</TableCell>
                <TableCell>
                  {account
                    ? `${account.code} · ${account.name}`
                    : `Account ${shortId(line.accountId)}`}
                </TableCell>
                <TableCell sx={NUMERIC}>{formatAmount(line.amount, currency)}</TableCell>
              </TableRow>
            );
          })}
          <TableRow>
            <TableCell component="th" scope="row" colSpan={2} sx={TOTAL}>
              Total from retained earnings
            </TableCell>
            <TableCell sx={{ ...NUMERIC, ...TOTAL }}>
              {formatAmount(linesTotal(lines), currency)}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </TableContainer>
  );
}
